/**
 * whatsapp.test.js — Lifecycle regression tests for whatsapp.js using mocked Baileys.
 */
import { jest } from '@jest/globals';
import EventEmitter from 'events';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

const tmpAuthDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wa-auth-test-'));

process.env.WHATSAPP_AUTH_DIR = tmpAuthDir;
process.env.RECONNECT_DELAY_MS = '50';
process.env.MAX_RECONNECT_ATTEMPTS = '3';
process.env.QR_EXPIRATION_MS = '120';
process.env.INIT_READY_TIMEOUT_MS = '100';
process.env.NODE_ENV = 'test';

const createdSockets = [];
const mockSaveCreds = jest.fn(() => Promise.resolve());
const mockForwardInboundMessage = jest.fn(() => Promise.resolve());
const mockUseMultiFileAuthState = jest.fn(async () => ({
  state: { creds: { me: null }, keys: {} },
  saveCreds: mockSaveCreds,
}));

const DisconnectReason = {
  loggedOut: 401,
  restartRequired: 515,
  connectionClosed: 428,
  timedOut: 408,
};

const mockMakeWASocket = jest.fn(() => {
  const ev = new EventEmitter();
  const s = {
    ev,
    logout: jest.fn(() => Promise.resolve()),
    end: jest.fn(),
    sendMessage: jest.fn(() => Promise.resolve({ key: { id: 'MSG-123' } })),
    // Mirror Baileys 7.3.0: onWhatsApp returns { jid, exists } with NO `lid` field
    onWhatsApp: jest.fn(async (jid) => [{ jid, exists: true }]),
    signalRepository: {
      lidMapping: {
        getLIDForPN: jest.fn(async () => null),
        getPNForLID: jest.fn(async () => null),
        getLIDsForPNs: jest.fn(async () => null),
        getPNsForLIDs: jest.fn(async () => null),
        storeLIDPNMappings: jest.fn(async () => {}),
      },
    },
    user: { id: '919999999999:1@s.whatsapp.net', lid: '12345@lid' },
    ws: { close: jest.fn(), isOpen: true },
  };
  createdSockets.push(s);
  return s;
});

jest.unstable_mockModule('../src/inboundForwarder.js', () => ({
  forwardInboundMessage: mockForwardInboundMessage,
}));

// Mirror Baileys 7.3.0 exports: NO `isJidUser`
jest.unstable_mockModule('@whiskeysockets/baileys', () => ({
  default: mockMakeWASocket,
  useMultiFileAuthState: mockUseMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion: jest.fn(async () => ({ version: [2, 3000, 1], isLatest: true })),
  makeCacheableSignalKeyStore: jest.fn((keys) => keys),
  isPnUser: jest.fn((jid) => typeof jid === 'string' && jid.endsWith('@s.whatsapp.net')),
  isLidUser: jest.fn((jid) => typeof jid === 'string' && jid.endsWith('@lid')),
  isHostedPnUser: jest.fn((jid) => typeof jid === 'string' && jid.endsWith('@hosted')),
  isHostedLidUser: jest.fn((jid) => typeof jid === 'string' && jid.endsWith('@hosted.lid')),
  jidDecode: jest.fn((jid) => {
    if (typeof jid !== 'string' || !jid.includes('@')) return undefined;
    const [left, server] = jid.split('@');
    const [user, dev] = left.split(':');
    return { user, server, device: dev ? Number(dev) : undefined };
  }),
}));

const wa = await import('../src/whatsapp.js');

afterAll(async () => {
  await wa.closeWhatsApp();
  await fs.rm(tmpAuthDir, { recursive: true, force: true });
});

describe('whatsapp.js lifecycle & recovery', () => {
  test('deduplicates concurrent initializeWhatsApp calls and omits deprecated printQRInTerminal', async () => {
    const beforeCount = createdSockets.length;
    await Promise.all([
      wa.initializeWhatsApp(),
      wa.initializeWhatsApp(),
      wa.initializeWhatsApp(),
    ]);
    expect(createdSockets.length - beforeCount).toBe(1);
    expect(mockUseMultiFileAuthState).toHaveBeenCalledWith(tmpAuthDir);
    const socketConfig = mockMakeWASocket.mock.calls[mockMakeWASocket.mock.calls.length - 1][0];
    expect('printQRInTerminal' in socketConfig).toBe(false);
  });

  test('tracks QR generation and expiration without returning expired QR', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.ev.emit('connection.update', { qr: 'secret-qr-value-1' });

    let state = wa.getConnectionState();
    expect(state.state).toBe('qr_pending');
    expect(state.qrAvailable).toBe(true);
    expect(state.qrExpired).toBe(false);
    expect(wa.getCurrentQr()).toBe('secret-qr-value-1');

    // Wait past QR_EXPIRATION_MS (120ms)
    await new Promise((r) => setTimeout(r, 150));

    state = wa.getConnectionState();
    expect(state.qrAvailable).toBe(false);
    expect(state.qrExpired).toBe(true);
    expect(wa.getCurrentQr()).toBeNull();
  });

  test('persists credentials and marks connected on open', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.ev.emit('creds.update');
    expect(mockSaveCreds).toHaveBeenCalled();

    active.ev.emit('connection.update', { connection: 'open' });
    const state = wa.getConnectionState();
    expect(state.state).toBe('connected');
    expect(state.connected).toBe(true);
    expect(state.authenticated).toBe(true);
    expect(wa.getCurrentQr()).toBeNull();
  });

  test('enters recoverable logged_out state on HTTP 401 without deleting auth files', async () => {
    const credsFile = path.join(tmpAuthDir, 'creds.json');
    await fs.writeFile(credsFile, '{"invalid":true}', 'utf8');

    const active = createdSockets[createdSockets.length - 1];
    active.ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 } } },
    });

    const state = wa.getConnectionState();
    expect(state.state).toBe('logged_out');
    expect(state.recoveryRequired).toBe(true);
    expect(state.lastDisconnectCode).toBe(401);

    // Auth file MUST still exist until explicit admin reset
    const exists = await fs.access(credsFile).then(() => true).catch(() => false);
    expect(exists).toBe(true);
  });

  test('resetWhatsAppSession clears auth files and reinitializes for new QR', async () => {
    const credsFile = path.join(tmpAuthDir, 'creds.json');
    await fs.writeFile(credsFile, '{"invalid":true}', 'utf8');

    const beforeCount = createdSockets.length;
    const result = await wa.resetWhatsAppSession();
    expect(result.success).toBe(true);
    expect(result.clearedEntries).toBeGreaterThanOrEqual(1);

    // Auth dir itself must still exist (Docker volume mount point)
    const dirExists = await fs.access(tmpAuthDir).then(() => true).catch(() => false);
    expect(dirExists).toBe(true);
    // Old credential file must be gone
    const fileExists = await fs.access(credsFile).then(() => true).catch(() => false);
    expect(fileExists).toBe(false);

    // A new socket must have been initialized
    expect(createdSockets.length).toBe(beforeCount + 1);
    const freshSock = createdSockets[createdSockets.length - 1];
    freshSock.ev.emit('connection.update', { qr: 'fresh-qr-after-reset' });
    expect(wa.getConnectionState().state).toBe('qr_pending');
    expect(wa.getCurrentQr()).toBe('fresh-qr-after-reset');
  });

  test('ignores close events from stale sockets', async () => {
    const staleSock = createdSockets[0];
    const currentStateBefore = wa.getConnectionState().state;
    staleSock.ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 } } },
    });
    expect(wa.getConnectionState().state).toBe(currentStateBefore);
  });

  test('reconnects automatically on temporary network disconnect', async () => {
    const active = createdSockets[createdSockets.length - 1];
    const beforeCount = createdSockets.length;

    active.ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 428 } } },
    });
    expect(wa.getConnectionState().state).toBe('disconnected');

    await new Promise((r) => setTimeout(r, 120));
    expect(createdSockets.length).toBe(beforeCount + 1);
  });

  test('closeWhatsApp does NOT call sock.logout (preserves session across restarts)', async () => {
    const active = createdSockets[createdSockets.length - 1];
    await wa.closeWhatsApp();
    expect(active.logout).not.toHaveBeenCalled();
    expect(active.end).toHaveBeenCalled();
  });
});

describe('whatsapp.js sendMessage, readiness & error classification', () => {
  test('extractSafeErrorDetails extracts Boom metadata without leaking secrets', () => {
    const err = new Error('bad-request');
    err.isBoom = true;
    err.output = { statusCode: 500 };
    err.data = { code: 400, text: 'bad-request', creds: 'SUPER_SECRET', message: 'PRIVATE_MSG' };

    const details = wa.extractSafeErrorDetails(err);
    expect(details.errMessage).toBe('bad-request');
    expect(details.isBoom).toBe(true);
    expect(details.boomStatusCode).toBe(500);
    expect(details.errData).toEqual({ code: 400, text: 'bad-request' });
    expect(JSON.stringify(details)).not.toContain('SUPER_SECRET');
    expect(JSON.stringify(details)).not.toContain('PRIVATE_MSG');
  });

  test('classifySendError maps Baileys assertNodeErrorFree bad-request to 400', () => {
    const err = new Error('bad-request');
    err.isBoom = true;
    err.output = { statusCode: 500 };
    err.data = 400; // Baileys passes { data: +errNode.attrs.code }

    const classified = wa.classifySendError(err);
    expect(classified.httpStatus).toBe(400);
    expect(classified.errorCategory).toBe('bad_request');
    expect(classified.code).toBe(400);
  });

  test('classifySendError maps invalid recipient, rate limit, unavailable, timeout and unknown', () => {
    const notFound = Object.assign(new Error('item-not-found'), { isBoom: true, data: 404, output: { statusCode: 500 } });
    expect(wa.classifySendError(notFound)).toMatchObject({ httpStatus: 400, errorCategory: 'invalid_recipient' });

    const rateLimit = Object.assign(new Error('rate-overlimit'), { isBoom: true, data: 429, output: { statusCode: 500 } });
    expect(wa.classifySendError(rateLimit)).toMatchObject({ httpStatus: 429, errorCategory: 'rate_limit' });

    const closed = Object.assign(new Error('Connection Closed'), { isBoom: true, output: { statusCode: 428 } });
    expect(wa.classifySendError(closed)).toMatchObject({ httpStatus: 503, errorCategory: 'unavailable' });

    const timeout = Object.assign(new Error('Timed Out'), { isBoom: true, output: { statusCode: 408 } });
    expect(wa.classifySendError(timeout)).toMatchObject({ httpStatus: 504, errorCategory: 'unknown' });

    const unknown = new Error('Unexpected protocol frame');
    expect(wa.classifySendError(unknown)).toMatchObject({ httpStatus: 500, errorCategory: 'unknown' });
  });

  test('sendMessage rejects disconnected socket with 503', async () => {
    const res = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(res.success).toBe(false);
    expect(res.httpStatus).toBe(503);
    expect(res.errorCategory).toBe('unavailable');
  });

  test('sendMessage rejects closed underlying WebSocket even when state is connected', async () => {
    await wa.resetWhatsAppSession();
    const active = createdSockets[createdSockets.length - 1];
    active.ws.readyState = 3; // CLOSED
    active.ev.emit('connection.update', { connection: 'open' });

    const state = wa.getConnectionState();
    expect(state.authenticated).toBe(true);
    expect(state.socketReady).toBe(false);
    expect(state.connected).toBe(false);

    const res = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(res.success).toBe(false);
    expect(res.httpStatus).toBe(503);
    expect(res.errorCategory).toBe('unavailable');
    expect(active.sendMessage).not.toHaveBeenCalled();

    active.ws.readyState = 1; // OPEN
    expect(wa.getConnectionState().socketReady).toBe(true);
  });

  test('sendMessage rejects invalid JID and sends exact text payload when ready', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.ws.readyState = 1;

    const badJidRes = await wa.sendMessage('120363012345@g.us', 'Hello');
    expect(badJidRes.success).toBe(false);
    expect(badJidRes.httpStatus).toBe(400);
    expect(badJidRes.errorCategory).toBe('invalid_recipient');
    expect(active.sendMessage).not.toHaveBeenCalled();

    const okRes = await wa.sendMessage('919876543210@s.whatsapp.net', '  Hello world  ');
    expect(okRes.success).toBe(true);
    expect(okRes.messageId).toBe('MSG-123');
    expect(active.sendMessage).toHaveBeenCalledWith(
      '919876543210@s.whatsapp.net',
      { text: 'Hello world' },
    );
  });

  test('sendMessage returns classified 400 when Baileys throws bad-request Boom error', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.ws.readyState = 1;
    const boomErr = Object.assign(new Error('bad-request'), {
      isBoom: true,
      output: { statusCode: 500 },
      data: 400,
    });
    active.sendMessage.mockRejectedValueOnce(boomErr);

    const res = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(res.success).toBe(false);
    expect(res.httpStatus).toBe(400);
    expect(res.errorCategory).toBe('bad_request');
    expect(res.error).toContain('bad-request');
    expect(res.error).toContain('400');
  });

  test('sendMessage uses canonical PN JID resolved by onWhatsApp without assuming lid field', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.ws.isOpen = true;
    active.ws.readyState = undefined; // Simulate real Baileys WebSocketClient
    active.sendMessage.mockClear();
    active.signalRepository.lidMapping.getLIDForPN.mockResolvedValueOnce('98765@lid');
    active.onWhatsApp.mockResolvedValueOnce([
      { jid: '5511987654321@s.whatsapp.net', exists: true },
    ]);

    const res = await wa.sendMessage('551187654321@s.whatsapp.net', 'Hello BR');
    expect(res.success).toBe(true);
    expect(active.onWhatsApp).toHaveBeenCalledWith('551187654321@s.whatsapp.net');
    expect(active.signalRepository.lidMapping.getLIDForPN).toHaveBeenCalledWith(
      '5511987654321@s.whatsapp.net',
      { useUSync: false },
    );
    expect(active.sendMessage).toHaveBeenCalledWith(
      '5511987654321@s.whatsapp.net',
      { text: 'Hello BR' },
    );
  });

  test('sendMessage accepts valid LID resolved by onWhatsApp without rejecting it', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.ws.isOpen = true;
    active.ws.readyState = undefined;
    active.sendMessage.mockClear();
    active.onWhatsApp.mockResolvedValueOnce([
      { jid: '7788990011@lid', exists: true },
    ]);

    const res = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello LID');
    expect(res.success).toBe(true);
    expect(active.sendMessage).toHaveBeenCalledWith(
      '7788990011@lid',
      { text: 'Hello LID' },
    );
  });

  test('resolveLidForPn and resolvePnForLid use signalRepository.lidMapping safely', async () => {
    const active = createdSockets[createdSockets.length - 1];
    expect(wa.isSupportedUserJid('919876543210@s.whatsapp.net')).toBe(true);
    expect(wa.isSupportedUserJid('123456@lid')).toBe(true);
    expect(wa.isSupportedUserJid('123456:99@hosted')).toBe(true);
    expect(wa.isSupportedUserJid('123456:99@hosted.lid')).toBe(true);
    expect(wa.isSupportedUserJid('120363012345@g.us')).toBe(false);
    expect(wa.isSupportedUserJid(null)).toBe(false);

    // PN -> LID
    active.signalRepository.lidMapping.getLIDForPN.mockResolvedValueOnce('987654321@lid');
    expect(await wa.resolveLidForPn(active, '919876543210@s.whatsapp.net')).toBe('987654321@lid');

    // Invalid value returned by mapping store is rejected (never fabricated)
    active.signalRepository.lidMapping.getLIDForPN.mockResolvedValueOnce('not-a-lid');
    expect(await wa.resolveLidForPn(active, '919876543210@s.whatsapp.net')).toBeNull();

    // Non-PN input skips lookup
    expect(await wa.resolveLidForPn(active, '987654321@lid')).toBeNull();

    // Mapping store error returns null safely
    active.signalRepository.lidMapping.getLIDForPN.mockRejectedValueOnce(new Error('store offline'));
    expect(await wa.resolveLidForPn(active, '919876543210@s.whatsapp.net')).toBeNull();

    // LID -> PN
    active.signalRepository.lidMapping.getPNForLID.mockResolvedValueOnce('919876543210:0@s.whatsapp.net');
    expect(await wa.resolvePnForLid(active, '987654321@lid')).toBe('919876543210:0@s.whatsapp.net');

    // Uncached LID -> null
    active.signalRepository.lidMapping.getPNForLID.mockResolvedValueOnce(null);
    expect(await wa.resolvePnForLid(active, '999999999@lid')).toBeNull();

    // Reverse lookup error returns null safely
    active.signalRepository.lidMapping.getPNForLID.mockRejectedValueOnce(new Error('reverse fail'));
    expect(await wa.resolvePnForLid(active, '987654321@lid')).toBeNull();
  });

  test('sendMessage does not auto-retry UNKNOWN or timeout send outcomes (no duplicate sends)', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.ws.isOpen = true;
    active.ws.readyState = undefined;
    active.sendMessage.mockClear();

    const timeoutErr = Object.assign(new Error('Timed Out'), {
      isBoom: true,
      output: { statusCode: 408 },
    });
    active.sendMessage.mockRejectedValueOnce(timeoutErr);

    const res = await wa.sendMessage('919876543210@s.whatsapp.net', 'Single attempt');
    expect(res).toMatchObject({
      success: false,
      httpStatus: 504,
      errorCategory: 'unknown',
    });
    expect(active.sendMessage).toHaveBeenCalledTimes(1);

    active.sendMessage.mockClear();
    active.sendMessage.mockRejectedValueOnce(new Error('Unexpected socket frame'));
    const resUnknown = await wa.sendMessage('919876543210@s.whatsapp.net', 'Single attempt 2');
    expect(resUnknown).toMatchObject({
      success: false,
      httpStatus: 500,
      errorCategory: 'unknown',
    });
    expect(active.sendMessage).toHaveBeenCalledTimes(1);
  });

  test('inbound messages.upsert resolves @lid using remoteJidAlt and lidMapping fallback', async () => {
    const active = createdSockets[createdSockets.length - 1];
    mockForwardInboundMessage.mockClear();

    // Case 1: remoteJidAlt carries PN
    active.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: {
            id: 'IN-1',
            fromMe: false,
            remoteJid: '123456789@lid',
            remoteJidAlt: '919876543210@s.whatsapp.net',
          },
          message: { conversation: 'Hi via alt' },
          messageTimestamp: 1730550000,
        },
      ],
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(mockForwardInboundMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: 'IN-1',
        from: '919876543210@s.whatsapp.net',
        body: 'Hi via alt',
      }),
    );

    // Case 2: No remoteJidAlt -> fallback to signalRepository.lidMapping.getPNForLID
    mockForwardInboundMessage.mockClear();
    active.signalRepository.lidMapping.getPNForLID.mockResolvedValueOnce('919112233445:0@s.whatsapp.net');
    active.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: {
            id: 'IN-2',
            fromMe: false,
            remoteJid: '987654321@lid',
          },
          message: { conversation: 'Hi via map' },
          messageTimestamp: 1730550001,
        },
      ],
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(mockForwardInboundMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: 'IN-2',
        from: '919112233445:0@s.whatsapp.net',
        body: 'Hi via map',
      }),
    );
  });

  test('sendMessage rejects unregistered recipient without calling sock.sendMessage', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.sendMessage.mockClear();
    active.onWhatsApp.mockResolvedValueOnce([]);

    const res = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(res.success).toBe(false);
    expect(res.httpStatus).toBe(404);
    expect(res.errorCategory).toBe('recipient_not_registered');
    expect(res.stage).toBe('recipient_lookup');
    expect(active.sendMessage).not.toHaveBeenCalled();
  });

  test('sendMessage rejects unresolvable and invalid resolved JIDs', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.sendMessage.mockClear();
    active.onWhatsApp.mockResolvedValueOnce(undefined);

    const unresolvable = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(unresolvable).toMatchObject({
      success: false,
      httpStatus: 400,
      errorCategory: 'recipient_unresolvable',
      stage: 'recipient_lookup',
    });

    active.onWhatsApp.mockResolvedValueOnce([{ jid: '120363012345@g.us', exists: true }]);
    const invalidResolved = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(invalidResolved).toMatchObject({
      success: false,
      httpStatus: 400,
      errorCategory: 'invalid_recipient',
      stage: 'recipient_lookup',
    });
    expect(active.sendMessage).not.toHaveBeenCalled();
  });

  test('sendMessage classifies recipient lookup failure and timeout', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.sendMessage.mockClear();

    const lookupTimeout = Object.assign(new Error('Timed Out'), {
      isBoom: true,
      output: { statusCode: 408 },
      stack: 'Error: Timed Out\n    at onWhatsApp (chats.js:154:25)',
    });
    active.onWhatsApp.mockRejectedValueOnce(lookupTimeout);
    const timeoutRes = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(timeoutRes).toMatchObject({
      success: false,
      httpStatus: 503,
      errorCategory: 'unavailable',
      stage: 'recipient_lookup',
    });

    const lookupBadReq = Object.assign(new Error('bad-request'), {
      isBoom: true,
      output: { statusCode: 500 },
      data: 400,
      stack: 'Error: bad-request\n    at assertNodeErrorFree (generic-utils.js:46:15)\n    at onWhatsApp (chats.js:154:25)',
    });
    active.onWhatsApp.mockRejectedValueOnce(lookupBadReq);
    const badReqRes = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(badReqRes).toMatchObject({
      success: false,
      httpStatus: 400,
      errorCategory: 'recipient_lookup_failed',
      stage: 'recipient_lookup',
    });
    expect(active.sendMessage).not.toHaveBeenCalled();
  });

  test('classifySendError distinguishes device_discovery and session_lookup failures', () => {
    const deviceErr = Object.assign(new Error('bad-request'), {
      isBoom: true,
      output: { statusCode: 500 },
      data: 400,
      stack: 'Error: bad-request\n    at assertNodeErrorFree (generic-utils.js:46:15)\n    at getUSyncDevices (messages-send.js:143:24)',
    });
    expect(wa.classifySendError(deviceErr)).toMatchObject({
      httpStatus: 400,
      errorCategory: 'device_discovery_failed',
      stage: 'device_discovery',
    });

    const sessionErr = Object.assign(new Error('bad-request'), {
      isBoom: true,
      output: { statusCode: 500 },
      data: 400,
      stack: 'Error: bad-request\n    at assertNodeErrorFree (generic-utils.js:46:15)\n    at query (socket.js:140:13)\n    at assertSessions (messages-send.js:176:28)',
    });
    expect(wa.classifySendError(sessionErr)).toMatchObject({
      httpStatus: 400,
      errorCategory: 'session_lookup_failed',
      stage: 'session_lookup',
    });
  });

  test('sendMessage classifies assertSessions bad-request error with session_lookup_failed and counts Baileys 7.x LID session files', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.ws.isOpen = true;
    active.ws.readyState = undefined;
    active.onWhatsApp.mockResolvedValueOnce([
      { jid: '919876543210@s.whatsapp.net', exists: true },
    ]);
    active.signalRepository.lidMapping.getLIDForPN.mockResolvedValueOnce('9876543210@lid');
    const sessionErr = Object.assign(new Error('bad-request'), {
      isBoom: true,
      output: { statusCode: 500 },
      data: 400,
      stack: 'Error: bad-request\n    at assertNodeErrorFree (generic-utils.js:46:15)\n    at query (socket.js:140:13)\n    at assertSessions (messages-send.js:176:28)',
    });
    active.sendMessage.mockRejectedValueOnce(sessionErr);

    await fs.writeFile(path.join(tmpAuthDir, 'session-919876543210.0.json'), '{}', 'utf8');
    await fs.writeFile(path.join(tmpAuthDir, 'session-9876543210_1.0.json'), '{}', 'utf8');
    const res = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(res).toMatchObject({
      success: false,
      httpStatus: 400,
      errorCategory: 'session_lookup_failed',
      stage: 'session_lookup',
    });
  });

  test('detects Baileys WebSocketClient isOpen=false even when readyState is undefined', async () => {
    const active = createdSockets[createdSockets.length - 1];
    active.sendMessage.mockClear();
    active.ws.readyState = undefined;
    active.ws.isOpen = false;

    const state = wa.getConnectionState();
    expect(state.authenticated).toBe(true);
    expect(state.socketReady).toBe(false);
    expect(state.connected).toBe(false);

    const res = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(res).toMatchObject({
      success: false,
      httpStatus: 503,
      errorCategory: 'unavailable',
      stage: 'socket_init',
    });
    expect(active.sendMessage).not.toHaveBeenCalled();

    active.ws.isOpen = true;
    expect(wa.getConnectionState().socketReady).toBe(true);
  });

  test('withholds socketReady during pending initialization notifications and flags timeout', async () => {
    await wa.resetWhatsAppSession();
    const active = createdSockets[createdSockets.length - 1];
    active.ws.isOpen = true;
    active.ws.readyState = undefined;

    active.ev.emit('connection.update', { receivedPendingNotifications: false });
    active.ev.emit('connection.update', { connection: 'open' });

    let state = wa.getConnectionState();
    expect(state.authenticated).toBe(true);
    expect(state.pendingNotifications).toBe(true);
    expect(state.initReady).toBe(false);
    expect(state.initTimedOut).toBe(false);
    expect(state.socketReady).toBe(false);

    const blockedRes = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(blockedRes).toMatchObject({
      success: false,
      httpStatus: 503,
      errorCategory: 'unavailable',
      stage: 'socket_init',
    });

    // Wait past INIT_READY_TIMEOUT_MS (100ms)
    await new Promise((r) => setTimeout(r, 140));
    state = wa.getConnectionState();
    expect(state.initTimedOut).toBe(true);
    expect(state.socketReady).toBe(false);

    const timeoutRes = await wa.sendMessage('919876543210@s.whatsapp.net', 'Hello');
    expect(timeoutRes).toMatchObject({
      success: false,
      httpStatus: 503,
      errorCategory: 'init_timeout',
      stage: 'socket_init',
    });

    // When pending notifications finally complete, socket becomes ready
    active.ev.emit('connection.update', { receivedPendingNotifications: true });
    state = wa.getConnectionState();
    expect(state.pendingNotifications).toBe(false);
    expect(state.initTimedOut).toBe(false);
    expect(state.initReady).toBe(true);
    expect(state.socketReady).toBe(true);
  });
});
