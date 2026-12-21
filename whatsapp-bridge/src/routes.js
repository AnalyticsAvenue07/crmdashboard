/**
 * routes.js — Express route handlers for the WhatsApp Bridge.
 *
 * Endpoints:
 *   POST /send            — Send a WhatsApp message (requires auth)
 *   GET  /health          — Service health (no auth required)
 *   GET  /status          — Detailed operational status (requires auth)
 *   GET  /auth/qr         — Return QR code for authentication (requires auth)
 *   POST /auth/logout     — Log out and reset session (requires auth)
 *
 * All endpoints sanitize error messages — no credentials, JIDs, or internal
 * stack traces are included in HTTP responses.
 */

import { Router } from 'express';
import { requireApiKey } from './middleware/authMiddleware.js';
import { normalizePhone, toWhatsAppJid } from './utils/phone.js';
import {
  sendMessage,
  getConnectionState,
  getCurrentQr,
  initializeWhatsApp,
  closeWhatsApp,
} from './whatsapp.js';
import logger from './utils/logger.js';

const router = Router();

const MAX_MESSAGE_LENGTH = 4096;  // WhatsApp max text message length

// ─────────────────────────────────────────────────────────────────────────────
// POST /send
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Send a WhatsApp message.
 *
 * Request body:
 *   { "to": "+919876543210", "message": "Hello" }
 *
 * Success response (200):
 *   { "success": true, "messageId": "actual-baileys-message-id" }
 *
 * Error responses:
 *   400 — invalid request (bad phone, empty message, etc.)
 *   503 — WhatsApp not connected / authenticated
 *   500 — Baileys send failure
 */
router.post('/send', requireApiKey(), async (req, res) => {
  const { to, message } = req.body || {};

  // ── Input validation ──────────────────────────────────────────────────────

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

  // ── Phone normalization ───────────────────────────────────────────────────

  const { normalized, error: phoneError } = normalizePhone(to);
  if (!normalized) {
    return res.status(400).json({
      success: false,
      error: phoneError || 'Invalid phone number.',
    });
  }

  // ── Connection check ──────────────────────────────────────────────────────

  const { connected, state } = getConnectionState();
  if (!connected) {
    const reason =
      state === 'qr_pending'
        ? 'WhatsApp requires authentication. Scan the QR code first.'
        : state === 'logged_out'
        ? 'WhatsApp session is logged out. Re-authentication required.'
        : 'WhatsApp is not connected. Service may be initializing.';
    return res.status(503).json({ success: false, error: reason });
  }

  // ── Convert to JID and send ───────────────────────────────────────────────

  const jid = toWhatsAppJid(normalized);

  logger.info({ jidLen: jid.length }, 'WA_SEND_REQUEST');

  const result = await sendMessage(jid, message.trim());

  if (!result.success) {
    // Distinguish "not connected" errors (503) from actual send failures (500)
    const isConnectivityError =
      result.error?.includes('not connected') ||
      result.error?.includes('not authenticated') ||
      result.error?.includes('logged out');

    const statusCode = isConnectivityError ? 503 : 500;
    logger.warn({ statusCode }, 'WA_SEND_FAILED');
    return res.status(statusCode).json({
      success: false,
      error: result.error || 'Failed to send WhatsApp message.',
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
 * Service health check. No authentication required.
 * Used by Docker HEALTHCHECK and FastAPI bridge connectivity check.
 *
 * Returns 200 always (service is running).
 * The `connected` field indicates WhatsApp session status.
 */
router.get('/health', requireApiKey({ requireAuth: false }), (req, res) => {
  const { connected, authenticated, state } = getConnectionState();
  return res.status(200).json({
    success: true,
    service: 'whatsapp-bridge',
    connected,
    authenticated,
    state,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /status
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Detailed operational status. Requires API key.
 * Does NOT expose session data, JIDs, or credentials.
 */
router.get('/status', requireApiKey(), (req, res) => {
  const { connected, authenticated, state, qrAvailable } = getConnectionState();

  const stateDescriptions = {
    initializing: 'Service is initializing the WhatsApp connection.',
    qr_pending: 'WhatsApp requires QR authentication. Scan the QR code via GET /auth/qr.',
    connecting: 'Connecting to WhatsApp servers.',
    connected: 'WhatsApp session is active and ready to send messages.',
    disconnected: 'WhatsApp is disconnected. Reconnection may be in progress.',
    logged_out: 'WhatsApp session was logged out. Re-authentication required.',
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
      qrRequired: state === 'qr_pending',
      qrAvailable,
    },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /auth/qr
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Return the current QR code for WhatsApp authentication.
 * REQUIRES authentication — never expose publicly through Nginx.
 *
 * The QR code is returned as a raw string for terminal rendering.
 * Use: `node -e "fetch(...).then(r=>r.text()).then(console.log)"` or curl.
 */
router.get('/auth/qr', requireApiKey(), (req, res) => {
  const { state } = getConnectionState();
  const qr = getCurrentQr();

  if (state === 'connected') {
    return res.status(200).json({
      success: true,
      message: 'WhatsApp is already authenticated and connected. No QR code needed.',
      state,
    });
  }

  if (!qr) {
    return res.status(503).json({
      success: false,
      error: state === 'logged_out'
        ? 'Session is logged out. Restart the bridge to generate a new QR code.'
        : 'No QR code is currently available. Check /status for connection state.',
      state,
    });
  }

  // Return QR as JSON — the admin renders it using qrcode-terminal locally
  // or any QR library. The raw string is the raw QR data, not an image.
  return res.status(200).json({
    success: true,
    qr,  // raw QR string — render with qrcode-terminal
    state,
    instruction: 'Open WhatsApp > Linked Devices > Link a Device, then scan this QR.',
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /auth/logout
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Gracefully log out and disconnect the WhatsApp session.
 * REQUIRES authentication.
 * After logout, the bridge enters logged_out state and requires restart + QR scan.
 */
router.post('/auth/logout', requireApiKey(), async (req, res) => {
  logger.warn('ADMIN_LOGOUT_REQUESTED');
  try {
    await closeWhatsApp();
    return res.status(200).json({
      success: true,
      message: 'WhatsApp session logged out. Restart the container and re-authenticate.',
    });
  } catch (err) {
    logger.error({ err: err.message }, 'LOGOUT_ERROR');
    return res.status(500).json({
      success: false,
      error: 'Logout failed. Check service logs.',
    });
  }
});

export default router;
