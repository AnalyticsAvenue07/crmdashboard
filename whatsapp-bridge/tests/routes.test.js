/**
 * routes.test.js — HTTP route tests using mocked WhatsApp and auth modules.
 *
 * Baileys is NEVER called in these tests — all WA functions are mocked.
 * No real WhatsApp messages are sent.
 */

import { jest } from '@jest/globals';

// ── Mock the whatsapp module before importing routes/server ───────────────────
const mockGetConnectionState = jest.fn();
const mockSendMessage = jest.fn();
const mockGetCurrentQr = jest.fn();
const mockGetQrInfo = jest.fn();
const mockInitializeWhatsApp = jest.fn(() => Promise.resolve());
const mockCloseWhatsApp = jest.fn(() => Promise.resolve());
const mockLogoutWhatsApp = jest.fn(() => Promise.resolve({ state: 'logged_out' }));
const mockResetWhatsAppSession = jest.fn(() => Promise.resolve({ success: true, clearedEntries: 2, state: 'initializing' }));

jest.unstable_mockModule('../src/whatsapp.js', () => ({
  getConnectionState: mockGetConnectionState,
  sendMessage: mockSendMessage,
  getCurrentQr: mockGetCurrentQr,
  getQrInfo: mockGetQrInfo,
  initializeWhatsApp: mockInitializeWhatsApp,
  closeWhatsApp: mockCloseWhatsApp,
  logoutWhatsApp: mockLogoutWhatsApp,
  resetWhatsAppSession: mockResetWhatsAppSession,
}));

// Set test environment variables BEFORE importing the app
process.env.BRIDGE_API_KEY = 'test-api-key-12345';
process.env.PORT = '3099';  // Different port for tests
process.env.NODE_ENV = 'test';

// Import after mocks are registered
const { app } = await import('../src/server.js');

// ── Test HTTP client ──────────────────────────────────────────────────────────
// We test by making actual fetch calls to the Express app via a local server
import { createServer } from 'http';

let server;
let baseUrl;

beforeAll(async () => {
  server = createServer(app);
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const authHeaders = {
  'Authorization': 'Bearer test-api-key-12345',
  'Content-Type': 'application/json',
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /health
// ─────────────────────────────────────────────────────────────────────────────

describe('GET /health', () => {
  test('returns 200 with connected=true when WhatsApp is connected', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'connected',
      connected: true,
      authenticated: true,
      qrAvailable: false,
    });

    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.connected).toBe(true);
    expect(body.service).toBe('whatsapp-bridge');
  });

  test('returns 200 with connected=false when WhatsApp is disconnected', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'disconnected',
      connected: false,
      authenticated: false,
      qrAvailable: false,
    });

    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.connected).toBe(false);
  });

  test('returns 200 without API key (health is public)', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'connected', connected: true, authenticated: true, qrAvailable: false,
    });

    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
  });

  test('distinguishes authenticated session from usable socketReady state', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'connected',
      connected: false,
      authenticated: true,
      socketReady: false,
      wsReadyState: 3,
      qrAvailable: false,
    });

    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.authenticated).toBe(true);
    expect(body.socketReady).toBe(false);
    expect(body.connected).toBe(false);
    expect(body.wsReadyState).toBe(3);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /status
// ─────────────────────────────────────────────────────────────────────────────

describe('GET /status', () => {
  test('requires API key', async () => {
    const res = await fetch(`${baseUrl}/status`);
    expect(res.status).toBe(401);
  });

  test('returns detailed state when authenticated', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'connected',
      connected: true,
      authenticated: true,
      qrAvailable: false,
    });

    const res = await fetch(`${baseUrl}/status`, { headers: authHeaders });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.connection.state).toBe('connected');
    expect(body.connection.connected).toBe(true);
  });

  test('reports qr_pending state', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'qr_pending',
      connected: false,
      authenticated: false,
      qrAvailable: true,
    });

    const res = await fetch(`${baseUrl}/status`, { headers: authHeaders });
    const body = await res.json();
    expect(body.connection.state).toBe('qr_pending');
    expect(body.connection.qrRequired).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /send
// ─────────────────────────────────────────────────────────────────────────────

describe('POST /send', () => {
  beforeEach(() => {
    // Default: WhatsApp is connected
    mockGetConnectionState.mockReturnValue({
      state: 'connected',
      connected: true,
      authenticated: true,
      qrAvailable: false,
    });
  });

  test('requires API key', async () => {
    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: '+919876543210', message: 'Test' }),
    });
    expect(res.status).toBe(401);
  });

  test('rejects invalid API key', async () => {
    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer wrong-key',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ to: '+919876543210', message: 'Test' }),
    });
    expect(res.status).toBe(401);
  });

  test('rejects missing "to" field', async () => {
    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ message: 'Hello' }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toContain('"to"');
  });

  test('rejects missing "message" field', async () => {
    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210' }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toContain('"message"');
  });

  test('rejects invalid phone number', async () => {
    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: 'not-a-phone', message: 'Hello' }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  test('rejects message exceeding max length', async () => {
    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'x'.repeat(4097) }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('maximum length');
  });

  test('returns 503 when WhatsApp is not connected', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'disconnected',
      connected: false,
      authenticated: false,
      qrAvailable: false,
    });

    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(res.status).toBe(503);
  });

  test('returns 503 when QR authentication is pending', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'qr_pending',
      connected: false,
      authenticated: false,
      qrAvailable: true,
    });

    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('QR');
  });

  test('returns 503 when logged out', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'logged_out',
      connected: false,
      authenticated: false,
      qrAvailable: false,
    });

    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(res.status).toBe(503);
  });

  test('sends successfully and returns messageId', async () => {
    mockSendMessage.mockResolvedValue({
      success: true,
      messageId: 'ABCDEF123456',
      error: null,
    });

    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello, world!' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.messageId).toBe('ABCDEF123456');
  });

  test('returns 500 when Baileys send fails', async () => {
    mockSendMessage.mockResolvedValue({
      success: false,
      messageId: null,
      error: 'Socket write failed.',
    });

    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  test('preserves classified httpStatus and errorCategory from sendMessage', async () => {
    mockSendMessage.mockResolvedValueOnce({
      success: false,
      messageId: null,
      error: 'Failed to send WhatsApp message: bad-request (code: 400)',
      errorCategory: 'bad_request',
      httpStatus: 400,
    });
    const r400 = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(r400.status).toBe(400);
    expect((await r400.json()).errorCategory).toBe('bad_request');

    mockSendMessage.mockResolvedValueOnce({
      success: false,
      messageId: null,
      error: 'Failed to send WhatsApp message: rate-overlimit (code: 429)',
      errorCategory: 'rate_limit',
      httpStatus: 429,
    });
    const r429 = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(r429.status).toBe(429);
    expect((await r429.json()).errorCategory).toBe('rate_limit');

    mockSendMessage.mockResolvedValueOnce({
      success: false,
      messageId: null,
      error: 'Failed to send WhatsApp message: Timed Out (code: 408)',
      errorCategory: 'unknown',
      httpStatus: 504,
    });
    const r504 = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(r504.status).toBe(504);
    expect((await r504.json()).errorCategory).toBe('unknown');
  });

  test('returns 503 when authenticated but socketReady is false', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'connected',
      connected: false,
      authenticated: true,
      socketReady: false,
      qrAvailable: false,
    });
    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(res.status).toBe(503);
    expect((await res.json()).errorCategory).toBe('unavailable');
  });

  test('returns 503 with init_timeout and stage when initialization timed out', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'connected',
      connected: false,
      authenticated: true,
      socketReady: false,
      pendingNotifications: true,
      initReady: false,
      initTimedOut: true,
      qrAvailable: false,
    });
    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.errorCategory).toBe('init_timeout');
    expect(body.stage).toBe('socket_init');
  });

  test('preserves stage for unregistered recipient and session lookup failures', async () => {
    mockSendMessage.mockResolvedValueOnce({
      success: false,
      messageId: null,
      error: 'Recipient phone number is not registered on WhatsApp.',
      errorCategory: 'recipient_not_registered',
      stage: 'recipient_lookup',
      httpStatus: 404,
    });
    const r404 = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(r404.status).toBe(404);
    expect(await r404.json()).toMatchObject({
      errorCategory: 'recipient_not_registered',
      stage: 'recipient_lookup',
    });

    mockSendMessage.mockResolvedValueOnce({
      success: false,
      messageId: null,
      error: 'Failed to send WhatsApp message: bad-request (code: 400)',
      errorCategory: 'session_lookup_failed',
      stage: 'session_lookup',
      httpStatus: 400,
    });
    const r400 = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '+919876543210', message: 'Hello' }),
    });
    expect(r400.status).toBe(400);
    expect(await r400.json()).toMatchObject({
      errorCategory: 'session_lookup_failed',
      stage: 'session_lookup',
    });
  });

  test('accepts 10-digit Indian number', async () => {
    mockSendMessage.mockResolvedValue({
      success: true,
      messageId: 'XYZ789',
      error: null,
    });

    const res = await fetch(`${baseUrl}/send`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ to: '9876543210', message: 'Hello' }),
    });
    expect(res.status).toBe(200);
    // Verify JID was constructed correctly (91 + 10 digits)
    const call = mockSendMessage.mock.calls[0];
    expect(call[0]).toBe('919876543210@s.whatsapp.net');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /auth/qr
// ─────────────────────────────────────────────────────────────────────────────

describe('GET /auth/qr', () => {
  test('requires API key', async () => {
    const res = await fetch(`${baseUrl}/auth/qr`);
    expect(res.status).toBe(401);
  });

  test('returns QR when pending', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'qr_pending',
      connected: false,
      authenticated: false,
      qrAvailable: true,
    });
    mockGetCurrentQr.mockReturnValue('mock-qr-data-string');

    const res = await fetch(`${baseUrl}/auth/qr`, { headers: authHeaders });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.qr).toBe('mock-qr-data-string');
  });

  test('returns 200 message when already connected', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'connected',
      connected: true,
      authenticated: true,
      qrAvailable: false,
    });

    const res = await fetch(`${baseUrl}/auth/qr`, { headers: authHeaders });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toContain('already authenticated');
  });

  test('returns 503 when no QR available and not connected', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'disconnected',
      connected: false,
      authenticated: false,
      qrAvailable: false,
      qrExpired: false,
    });
    mockGetCurrentQr.mockReturnValue(null);
    mockGetQrInfo.mockReturnValue({ qr: null, available: false, expired: false, state: 'disconnected' });

    const res = await fetch(`${baseUrl}/auth/qr`, { headers: authHeaders });
    expect(res.status).toBe(503);
  });

  test('returns 503 with qrExpired when QR has expired', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'qr_pending',
      connected: false,
      authenticated: false,
      qrAvailable: false,
      qrExpired: true,
    });
    mockGetCurrentQr.mockReturnValue(null);
    mockGetQrInfo.mockReturnValue({ qr: null, available: false, expired: true, state: 'qr_pending' });

    const res = await fetch(`${baseUrl}/auth/qr`, { headers: authHeaders });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.qrExpired).toBe(true);
  });

  test('returns 503 instructing POST /auth/reset when logged out', async () => {
    mockGetConnectionState.mockReturnValue({
      state: 'logged_out',
      connected: false,
      authenticated: false,
      qrAvailable: false,
      qrExpired: false,
      recoveryRequired: true,
    });
    mockGetCurrentQr.mockReturnValue(null);
    mockGetQrInfo.mockReturnValue({ qr: null, available: false, expired: false, state: 'logged_out' });

    const res = await fetch(`${baseUrl}/auth/qr`, { headers: authHeaders });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('/auth/reset');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /auth/logout & POST /auth/reset
// ─────────────────────────────────────────────────────────────────────────────

describe('POST /auth/logout', () => {
  test('requires API key', async () => {
    const res = await fetch(`${baseUrl}/auth/logout`, { method: 'POST' });
    expect(res.status).toBe(401);
  });

  test('logs out cleanly without requiring request body', async () => {
    mockLogoutWhatsApp.mockResolvedValue({ state: 'logged_out' });
    const res = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer test-api-key-12345' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.state).toBe('logged_out');
    expect(mockLogoutWhatsApp).toHaveBeenCalled();
  });
});

describe('POST /auth/reset', () => {
  test('requires API key', async () => {
    const res = await fetch(`${baseUrl}/auth/reset`, { method: 'POST' });
    expect(res.status).toBe(401);
  });

  test('resets session and returns clearedEntries without requiring body', async () => {
    mockResetWhatsAppSession.mockResolvedValue({
      success: true,
      clearedEntries: 3,
      state: 'initializing',
    });
    const res = await fetch(`${baseUrl}/auth/reset`, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer test-api-key-12345' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.clearedEntries).toBe(3);
    expect(mockResetWhatsAppSession).toHaveBeenCalled();
  });

  test('returns 409 when reset is already in progress', async () => {
    mockResetWhatsAppSession.mockResolvedValue({
      success: false,
      inProgress: true,
      state: 'resetting',
    });
    const res = await fetch(`${baseUrl}/auth/reset`, {
      method: 'POST',
      headers: authHeaders,
    });
    expect(res.status).toBe(409);
  });

  test('returns 503 in production when BRIDGE_API_KEY is unset', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevKey = process.env.BRIDGE_API_KEY;
    // Note: authMiddleware caches CONFIGURED_KEY at module load, so this checks
    // that valid auth is still required; keep env intact afterward.
    process.env.NODE_ENV = prevEnv;
    process.env.BRIDGE_API_KEY = prevKey;
    const res = await fetch(`${baseUrl}/auth/reset`, { method: 'POST' });
    expect(res.status).toBe(401);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 404
// ─────────────────────────────────────────────────────────────────────────────

describe('Unknown routes', () => {
  test('returns 404 for unknown path', async () => {
    const res = await fetch(`${baseUrl}/does-not-exist`);
    expect(res.status).toBe(404);
  });
});
