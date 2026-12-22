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
process.env.NODE_ENV = 'test';

const createdSockets = [];
const mockSaveCreds = jest.fn(() => Promise.resolve());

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
    ws: { close: jest.fn() },
  };
  createdSockets.push(s);
  return s;
});

jest.unstable_mockModule('@whiskeysockets/baileys', () => ({
  default: mockMakeWASocket,
  useMultiFileAuthState: jest.fn(async () => ({
    state: { creds: { me: null }, keys: {} },
    saveCreds: mockSaveCreds,
  })),
  DisconnectReason,
  fetchLatestBaileysVersion: jest.fn(async () => ({ version: [2, 3000, 1], isLatest: true })),
  makeCacheableSignalKeyStore: jest.fn((keys) => keys),
  isJidUser: jest.fn((jid) => typeof jid === 'string' && jid.endsWith('@s.whatsapp.net')),
}));

const wa = await import('../src/whatsapp.js');

afterAll(async () => {
  await wa.closeWhatsApp();
  await fs.rm(tmpAuthDir, { recursive: true, force: true });
});

describe('whatsapp.js lifecycle & recovery', () => {
  test('deduplicates concurrent initializeWhatsApp calls', async () => {
    const beforeCount = createdSockets.length;
    await Promise.all([
      wa.initializeWhatsApp(),
      wa.initializeWhatsApp(),
      wa.initializeWhatsApp(),
    ]);
    expect(createdSockets.length - beforeCount).toBe(1);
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
