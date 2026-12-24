/**
 * routes.js — Express route handlers for the WhatsApp Bridge.
 *
 * Endpoints:
 *   POST /send            — Send a WhatsApp message (requires auth)
 *   GET  /health          — Service health (no auth required; separate from WA auth)
 *   GET  /status          — Detailed operational status (requires auth)
 *   GET  /auth/qr         — Return QR code for authentication (requires auth)
 *   POST /auth/logout     — Log out session into recoverable logged_out state (requires auth)
 *   POST /auth/reset      — Wipe invalid auth creds and reinitialize for new QR (requires auth)
 *
 * All endpoints sanitize error messages — no credentials, JIDs, or internal
 * stack traces are included in HTTP responses.
 */

import { Router } from 'express';
import { requireApiKey } from './middleware/authMiddleware.js';
import { normalizePhone, toWhatsAppJid, isValidUserJid } from './utils/phone.js';
import {
  sendMessage,
  getConnectionState,
  getCurrentQr,
  getQrInfo,
  logoutWhatsApp,
  resetWhatsAppSession,
} from './whatsapp.js';
import logger from './utils/logger.js';

const router = Router();

const MAX_MESSAGE_LENGTH = 4096;  // WhatsApp max text message length

// ─────────────────────────────────────────────────────────────────────────────
// POST /send
// ─────────────────────────────────────────────────────────────────────────────

router.post('/send', requireApiKey(), async (req, res) => {
  const { to, message } = req.body || {};

  if (!to || typeof to !== 'string' || !to.trim()) {
    return res.status(400).json({
      success: false,
      error: 'Missing required field: "to" (recipient phone number).',
    });
  }

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({
      success: false,
      error: 'Missing required field: "message" (message body).',
    });
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      success: false,
      error: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`,
    });
  }

  const { normalized, error: phoneError } = normalizePhone(to);
  if (!normalized) {
    return res.status(400).json({
      success: false,
      error: phoneError || 'Invalid phone number.',
    });
  }

  const {
    connected,
    authenticated,
    socketReady,
    pendingNotifications,
    initReady,
    initTimedOut,
    state,
  } = getConnectionState();
  const isReady = connected && (socketReady === undefined ? true : Boolean(socketReady));
  if (!isReady) {
    const reason =
      state === 'qr_pending'
        ? 'WhatsApp requires authentication. Scan the QR code first.'
        : state === 'logged_out'
        ? 'WhatsApp session is logged out. Re-authentication required.'
        : state === 'connecting' || state === 'initializing'
        ? `WhatsApp is currently ${state}. Please wait until the connection is open.`
        : pendingNotifications
        ? (
          initTimedOut
            ? 'WhatsApp initialization timed out waiting for pending notifications. Connection is degraded.'
            : 'WhatsApp is still finishing connection initialization. Please retry shortly.'
        )
        : authenticated && !isReady
        ? 'WhatsApp session is authenticated, but the socket is not currently ready to send.'
        : 'WhatsApp is not connected. Service may be initializing.';
    return res.status(503).json({
      success: false,
      error: reason,
      errorCategory: initTimedOut ? 'init_timeout' : 'unavailable',
      stage: 'socket_init',
    });
  }

  let jid;
  try {
    jid = toWhatsAppJid(normalized);
  } catch (err) {
    return res.status(400).json({
      success: false,
      error: err.message || 'Invalid recipient phone number.',
      errorCategory: 'invalid_recipient',
    });
  }
  if (!isValidUserJid(jid)) {
    return res.status(400).json({
      success: false,
      error: 'Invalid recipient JID format.',
      errorCategory: 'invalid_recipient',
    });
  }
  logger.info({ jidLen: jid.length }, 'WA_SEND_REQUEST');

  const result = await sendMessage(jid, message.trim());

  if (!result.success) {
    const fallbackIsConnectivity =
      result.error?.includes('not connected') ||
      result.error?.includes('not authenticated') ||
      result.error?.includes('logged out') ||
      result.error?.includes('socket is not open');

    const statusCode = typeof result.httpStatus === 'number'
      ? result.httpStatus
      : (fallbackIsConnectivity ? 503 : 500);
    const errorCategory = result.errorCategory
      || (fallbackIsConnectivity ? 'unavailable' : 'unknown');
    const stage = result.stage || 'send_message';

    logger.warn({ statusCode, errorCategory, stage }, 'WA_SEND_FAILED');
    return res.status(statusCode).json({
      success: false,
      error: result.error || 'Failed to send WhatsApp message.',
      errorCategory,
      stage,
    });
  }

  return res.status(200).json({
    success: true,
    messageId: result.messageId,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /health
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Service liveness health check. No authentication required.
 * Always returns 200 when the Express process is alive so Docker healthcheck
 * stays decoupled from WhatsApp authentication/connection state.
 */
router.get('/health', requireApiKey({ requireAuth: false }), (req, res) => {
  const {
    connected,
    authenticated,
    socketReady,
    wsReadyState,
    pendingNotifications,
    initReady,
    initTimedOut,
    state,
    recoveryRequired,
  } = getConnectionState();
  const isReady = Boolean(socketReady !== undefined ? socketReady : connected);
  return res.status(200).json({
    success: true,
    service: 'whatsapp-bridge',
    connected: Boolean(connected),
    authenticated: Boolean(authenticated),
    socketReady: isReady,
    wsReadyState: wsReadyState ?? null,
    pendingNotifications: Boolean(pendingNotifications),
    initReady: initReady === undefined ? isReady : Boolean(initReady),
    initTimedOut: Boolean(initTimedOut),
    state,
    recoveryRequired: Boolean(recoveryRequired),
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /status
// ─────────────────────────────────────────────────────────────────────────────

router.get('/status', requireApiKey(), (req, res) => {
  const {
    connected,
    authenticated,
    socketReady,
    wsReadyState,
    pendingNotifications,
    initReady,
    initTimedOut,
    state,
    qrAvailable,
    qrExpired,
    qrGeneratedAt,
    qrExpiresAt,
    recoveryRequired,
    lastDisconnectCode,
  } = getConnectionState();

  const stateDescriptions = {
    initializing: 'Service is initializing the WhatsApp connection.',
    qr_pending: 'WhatsApp requires QR authentication. Retrieve the QR code via GET /auth/qr.',
    connecting: 'Connecting to WhatsApp servers.',
    connected: 'WhatsApp session is active and ready to send messages.',
    disconnected: 'WhatsApp is disconnected. Reconnection may be in progress.',
    logged_out: 'WhatsApp session was logged out (HTTP 401). Administrator must call POST /auth/reset to clear invalid credentials and generate a new QR code.',
    resetting: 'Resetting WhatsApp authentication credentials and reinitializing session.',
  };

  return res.status(200).json({
    success: true,
    service: 'whatsapp-bridge',
    version: '1.0.0',
    connection: {
      state,
      description: stateDescriptions[state] || 'Unknown state.',
      connected,
      authenticated,
      socketReady: Boolean(socketReady !== undefined ? socketReady : connected),
      wsReadyState: wsReadyState ?? null,
      pendingNotifications: Boolean(pendingNotifications),
      initReady: initReady === undefined ? Boolean(socketReady !== undefined ? socketReady : connected) : Boolean(initReady),
      initTimedOut: Boolean(initTimedOut),
      qrRequired: state === 'qr_pending',
      qrAvailable,
      qrExpired: Boolean(qrExpired),
      qrGeneratedAt: qrGeneratedAt || null,
      qrExpiresAt: qrExpiresAt || null,
      recoveryRequired: Boolean(recoveryRequired),
      lastDisconnectCode: lastDisconnectCode ?? null,
    },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /auth/qr
// ─────────────────────────────────────────────────────────────────────────────

router.get('/auth/qr', requireApiKey(), (req, res) => {
  const { state, qrExpired, qrGeneratedAt, qrExpiresAt } = getConnectionState();
  const qr = getCurrentQr();
  const info = typeof getQrInfo === 'function' ? getQrInfo() : null;
  const expired = Boolean(qrExpired || info?.expired);

  if (state === 'connected') {
    return res.status(200).json({
      success: true,
      message: 'WhatsApp is already authenticated and connected. No QR code needed.',
      state,
    });
  }

  if (expired) {
    return res.status(503).json({
      success: false,
      error: 'The current QR code has expired. Wait for refresh or call POST /auth/reset to generate a new QR code.',
      state,
      qrExpired: true,
    });
  }

  if (!qr) {
    return res.status(503).json({
      success: false,
      error: state === 'logged_out'
        ? 'Session is logged out. Call POST /auth/reset to clear invalid credentials and generate a new QR code.'
        : 'No QR code is currently available. Check /status for connection state.',
      state,
    });
  }

  return res.status(200).json({
    success: true,
    qr,
    state,
    generatedAt: qrGeneratedAt || info?.generatedAt || null,
    expiresAt: qrExpiresAt || info?.expiresAt || null,
    instruction: 'Open WhatsApp > Linked Devices > Link a Device, then scan this QR.',
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /auth/logout
// ─────────────────────────────────────────────────────────────────────────────

router.post('/auth/logout', requireApiKey(), async (req, res) => {
  logger.warn('ADMIN_LOGOUT_REQUESTED');
  try {
    const result = await logoutWhatsApp();
    return res.status(200).json({
      success: true,
      state: result?.state || 'logged_out',
      message: 'WhatsApp session logged out. Call POST /auth/reset to clear credentials and generate a new QR code.',
    });
  } catch (err) {
    logger.error({ err: err.message }, 'LOGOUT_ERROR');
    return res.status(500).json({
      success: false,
      error: 'Logout failed. Check service logs.',
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /auth/reset
// ─────────────────────────────────────────────────────────────────────────────

router.post('/auth/reset', requireApiKey(), async (req, res) => {
  logger.warn('ADMIN_SESSION_RESET_REQUESTED');
  try {
    const result = await resetWhatsAppSession();
    if (result?.inProgress) {
      return res.status(409).json({
        success: false,
        state: result.state,
        error: 'A session reset is already in progress.',
      });
    }
    return res.status(200).json({
      success: true,
      state: result?.state || 'initializing',
      clearedEntries: result?.clearedEntries ?? 0,
      message: 'WhatsApp authentication credentials reset. Reinitializing session; retrieve the new QR via GET /auth/qr.',
    });
  } catch (err) {
    logger.error({ err: err.message }, 'SESSION_RESET_ERROR');
    return res.status(500).json({
      success: false,
      error: 'Session reset failed. Check service logs.',
    });
  }
});

export default router;
