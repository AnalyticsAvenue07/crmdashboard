/**
 * whatsapp.js — WhatsApp connection management using @whiskeysockets/baileys.
 *
 * Responsibilities:
 *  - Initialize and maintain a single Baileys socket instance.
 *  - Persist authentication state to AUTH_DIR (mounted Docker volume).
 *  - Handle HTTP 401 / loggedOut cleanly by entering recoverable `logged_out` state.
 *  - Provide explicit admin-controlled logout and session reset (credential wipe + reinit).
 *  - Reconnect on temporary network failures with capped backoff and single timer.
 *  - Track QR generation and expiration without logging QR strings or credentials.
 *  - Preserve active sessions across graceful container shutdowns (never logout on SIGTERM).
 */

import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  default as makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  isJidUser,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import logger from './utils/logger.js';
import { forwardInboundMessage } from './inboundForwarder.js';

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const AUTH_DIR = process.env.WHATSAPP_AUTH_DIR
  || path.join(__dirname, '..', 'auth_data');

const RECONNECT_DELAY_MS = parseInt(process.env.RECONNECT_DELAY_MS || '5000', 10);
const MAX_RECONNECT_ATTEMPTS = parseInt(process.env.MAX_RECONNECT_ATTEMPTS || '10', 10);
const QR_EXPIRATION_MS = parseInt(process.env.QR_EXPIRATION_MS || '60000', 10);

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────

/** @type {'initializing'|'qr_pending'|'connecting'|'connected'|'disconnected'|'logged_out'|'resetting'} */
let connectionState = 'disconnected';

/** Current QR code string (never logged). Cleared once connected or closed. */
let currentQr = null;

/** Epoch ms when the current QR code was generated. */
let qrGeneratedAt = null;

/** Last disconnect status code reported by Baileys (e.g. 401, 408, 515). */
let lastDisconnectCode = null;

/** The active Baileys socket instance. */
let sock = null;

/** Whether an initialization attempt is currently in progress. */
let initInProgress = false;

/** Whether an explicit admin session reset is currently in progress. */
let resetInProgress = false;

/** Reconnection attempt counter. */
let reconnectAttempts = 0;

/** Reconnection timer handle (at most one active at a time). */
let reconnectTimer = null;

/** Whether graceful process shutdown has been requested. */
let shuttingDown = false;

/** Stored callbacks from the initial caller so resets/reconnects reuse them. */
let registeredCallbacks = {};

// ─────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────────────────────────────────────────

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function clearQrState() {
  currentQr = null;
  qrGeneratedAt = null;
}

function isQrExpired() {
  if (!currentQr || !qrGeneratedAt) return false;
  return Date.now() - qrGeneratedAt >= QR_EXPIRATION_MS;
}

function scheduleReconnect(delayMs, callbacks) {
  if (shuttingDown || resetInProgress) return;
  clearReconnectTimer();
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    initializeWhatsApp(callbacks).catch((err) => {
      logger.error({ err: err.message }, 'WA_RECONNECT_CALL_ERROR');
    });
  }, delayMs);
}

function detachAndCloseSocket(targetSock, mode = 'end') {
  if (!targetSock) return Promise.resolve();
  try {
    targetSock.ev?.removeAllListeners?.();
  } catch {
    // Best-effort listener cleanup
  }

  if (mode === 'logout' && typeof targetSock.logout === 'function') {
    return Promise.resolve(targetSock.logout()).catch(() => {});
  }

  if (typeof targetSock.end === 'function') {
    try {
      targetSock.end(undefined);
    } catch {
      // Best-effort close
    }
  } else if (targetSock.ws && typeof targetSock.ws.close === 'function') {
    try {
      targetSock.ws.close();
    } catch {
      // Best-effort close
    }
  }
  return Promise.resolve();
}

/**
 * Safely clear all persisted credential files inside AUTH_DIR without deleting
 * AUTH_DIR itself (it is typically a mounted Docker volume root).
 */
async function clearAuthDirectoryContents() {
  await fs.mkdir(AUTH_DIR, { recursive: true });
  const entries = await fs.readdir(AUTH_DIR);
  let removed = 0;
  for (const entry of entries) {
    const fullPath = path.join(AUTH_DIR, entry);
    await fs.rm(fullPath, { recursive: true, force: true });
    removed++;
  }
  return removed;
}

function _hashJid(jid) {
  return crypto.createHash('sha256').update(jid).digest('hex').slice(0, 8);
}

// ─────────────────────────────────────────────────────────────────────────────
// State accessors
// ─────────────────────────────────────────────────────────────────────────────

export function getConnectionState() {
  const hasQr = connectionState === 'qr_pending' && currentQr !== null;
  const expired = hasQr && isQrExpired();
  const qrAvailable = hasQr && !expired;

  return {
    state: connectionState,
    qrAvailable,
    qrExpired: expired,
    qrGeneratedAt: qrGeneratedAt ? new Date(qrGeneratedAt).toISOString() : null,
    qrExpiresAt: qrGeneratedAt ? new Date(qrGeneratedAt + QR_EXPIRATION_MS).toISOString() : null,
    connected: connectionState === 'connected',
    authenticated: connectionState === 'connected',
    recoveryRequired: connectionState === 'logged_out',
    lastDisconnectCode,
  };
}

/**
 * Return the current unexpired QR string, or null if unavailable/expired.
 */
export function getCurrentQr() {
  if (connectionState !== 'qr_pending' || !currentQr) return null;
  if (isQrExpired()) return null;
  return currentQr;
}

/**
 * Return QR metadata alongside the raw QR string (never log this return value).
 */
export function getQrInfo() {
  const expired = Boolean(currentQr && qrGeneratedAt && isQrExpired());
  const available = connectionState === 'qr_pending' && Boolean(currentQr) && !expired;
  return {
    qr: available ? currentQr : null,
    available,
    expired,
    generatedAt: qrGeneratedAt ? new Date(qrGeneratedAt).toISOString() : null,
    expiresAt: qrGeneratedAt ? new Date(qrGeneratedAt + QR_EXPIRATION_MS).toISOString() : null,
    state: connectionState,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Connection initialization
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Initialize the WhatsApp socket.
 * Safe to call multiple times — concurrent or duplicate calls are deduplicated.
 *
 * @param {{ onQr?: (qr: string) => void }} [callbacks]
 */
export async function initializeWhatsApp(callbacks = {}) {
  if (callbacks && Object.keys(callbacks).length > 0) {
    registeredCallbacks = { ...registeredCallbacks, ...callbacks };
  }
  const activeCallbacks = registeredCallbacks;

  if (shuttingDown) {
    logger.info('WA_INIT_SKIPPED | shutting down');
    return;
  }

  if (resetInProgress) {
    logger.info('WA_INIT_SKIPPED | session reset in progress');
    return;
  }

  if (initInProgress || sock !== null) {
    logger.info({ state: connectionState, hasSocket: sock !== null }, 'WA_INIT_SKIPPED | initialization already active');
    return;
  }

  // Cancel any stale scheduled reconnect before starting a fresh attempt
  clearReconnectTimer();

  initInProgress = true;
  connectionState = 'initializing';
  clearQrState();

  try {
    logger.info({ authDir: AUTH_DIR }, 'WA_INIT_START');

    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const { version, isLatest } = await fetchLatestBaileysVersion();
    logger.info({ version, isLatest }, 'WA_BAILEYS_VERSION');

    // Re-check shutdown/reset after async awaits
    if (shuttingDown || resetInProgress) {
      initInProgress = false;
      logger.info('WA_INIT_ABORTED | shutdown or reset occurred during setup');
      return;
    }

    const currentSock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      printQRInTerminal: false,
      logger: logger.child({ module: 'baileys' }),
      browser: ['TeleCRM-Bridge', 'Chrome', '124.0.0'],
      syncFullHistory: false,
      getMessage: async () => undefined,
    });

    sock = currentSock;
    connectionState = 'connecting';

    // ── Credential persistence ──────────────────────────────────────────────
    currentSock.ev.on('creds.update', async () => {
      if (sock !== currentSock) return;
      try {
        await saveCreds();
      } catch (err) {
        logger.error({ err: err.message }, 'WA_CREDS_SAVE_ERROR');
      }
    });

    // ── Connection state management ─────────────────────────────────────────
    currentSock.ev.on('connection.update', async (update) => {
      // Ignore stale events from replaced/closed sockets
      if (sock !== currentSock) return;

      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        // Store QR code without logging its content
        currentQr = qr;
        qrGeneratedAt = Date.now();
        connectionState = 'qr_pending';
        initInProgress = false;
        logger.info(
          { expiresAt: new Date(qrGeneratedAt + QR_EXPIRATION_MS).toISOString() },
          'WA_QR_GENERATED — retrieve via authenticated GET /auth/qr',
        );

        if (typeof activeCallbacks.onQr === 'function') {
          activeCallbacks.onQr(qr);
        }
      }

      if (connection === 'close') {
        clearQrState();
        clearReconnectTimer();

        const statusCode = lastDisconnect?.error?.output?.statusCode
          ?? (lastDisconnect?.error ? new Boom(lastDisconnect.error).output?.statusCode : null)
          ?? null;
        lastDisconnectCode = statusCode;

        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const isRestartRequired = statusCode === DisconnectReason.restartRequired;

        logger.info(
          { statusCode, isLoggedOut, isRestartRequired },
          'WA_CONNECTION_CLOSED',
        );

        sock = null;
        initInProgress = false;
        detachAndCloseSocket(currentSock, 'end');

        if (shuttingDown || resetInProgress) {
          connectionState = shuttingDown ? 'disconnected' : 'resetting';
          return;
        }

        if (isLoggedOut) {
          connectionState = 'logged_out';
          logger.warn('WA_LOGGED_OUT — auth credentials invalidated. Admin must call POST /auth/reset to clear credentials and generate a new QR.');
          // Never auto-delete credentials on disconnect; require explicit admin reset
          return;
        }

        connectionState = 'disconnected';

        if (isRestartRequired) {
          logger.info('WA_RESTART_REQUIRED — scheduling immediate reconnect');
          scheduleReconnect(1000, activeCallbacks);
          return;
        }

        if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
          reconnectAttempts++;
          const delay = RECONNECT_DELAY_MS * Math.min(reconnectAttempts, 6);
          logger.info(
            { attempt: reconnectAttempts, delayMs: delay },
            'WA_RECONNECT_SCHEDULED',
          );
          scheduleReconnect(delay, activeCallbacks);
        } else {
          logger.error(
            { maxAttempts: MAX_RECONNECT_ATTEMPTS },
            'WA_RECONNECT_EXHAUSTED — manual recovery required',
          );
        }
      }

      if (connection === 'open') {
        clearQrState();
        clearReconnectTimer();
        connectionState = 'connected';
        lastDisconnectCode = null;
        reconnectAttempts = 0;
        initInProgress = false;
        logger.info('WA_CONNECTED — WhatsApp session is active');
      }
    });

    // ── Incoming message handler ────────────────────────────────────────────
    currentSock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (sock !== currentSock) return;
      if (type !== 'notify') return;
      for (const msg of messages) {
        try {
          if (msg.key?.fromMe) continue;
          const remoteJid = msg.key?.remoteJid || '';
          if (remoteJid.endsWith('@g.us')) continue;
          const msgContent = msg.message;
          if (!msgContent) continue;
          let body = '';
          let messageType = 'unknown';
          if (msgContent.conversation) { body = msgContent.conversation; messageType = 'text'; }
          else if (msgContent.extendedTextMessage?.text) { body = msgContent.extendedTextMessage.text; messageType = 'text'; }
          else if (msgContent.imageMessage) { body = msgContent.imageMessage.caption || ''; messageType = 'image'; }
          else if (msgContent.documentMessage) { body = msgContent.documentMessage.caption || ''; messageType = 'document'; }
          else if (msgContent.audioMessage) { messageType = 'audio'; }
          else if (msgContent.videoMessage) { body = msgContent.videoMessage.caption || ''; messageType = 'video'; }
          else if (msgContent.stickerMessage) { messageType = 'sticker'; }
          const messageId = msg.key?.id || '';
          const timestamp = msg.messageTimestamp
            ? (typeof msg.messageTimestamp === 'object' ? Number(msg.messageTimestamp.low || msg.messageTimestamp) : Number(msg.messageTimestamp))
            : Math.floor(Date.now() / 1000);
          logger.info({ type: messageType, jidLen: remoteJid.length }, 'WA_INBOUND_MESSAGE');
          await forwardInboundMessage({
            messageId,
            from: remoteJid,
            to: '',
            body,
            timestamp,
            messageType,
            fromMe: false,
            isGroup: false,
          }).catch((err) => {
            logger.error({ err: err.message }, 'WA_INBOUND_FORWARD_ERROR');
          });
        } catch (err) {
          logger.error({ err: err.message }, 'WA_INBOUND_HANDLER_ERROR');
        }
      }
    });
  } catch (err) {
    clearQrState();
    connectionState = 'disconnected';
    sock = null;
    initInProgress = false;
    logger.error({ err: err.message }, 'WA_INIT_ERROR');

    if (!shuttingDown && !resetInProgress && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
      reconnectAttempts++;
      const delay = RECONNECT_DELAY_MS * Math.min(reconnectAttempts, 6);
      logger.info({ attempt: reconnectAttempts, delayMs: delay }, 'WA_INIT_RETRY_SCHEDULED');
      scheduleReconnect(delay, activeCallbacks);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Admin-controlled logout & session reset
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Explicitly log out the WhatsApp session on administrator request.
 * Unlinks the device and enters recoverable `logged_out` state without
 * permanently setting `shuttingDown` or deleting auth files.
 */
export async function logoutWhatsApp() {
  clearReconnectTimer();
  clearQrState();

  const existingSock = sock;
  sock = null;
  initInProgress = false;
  lastDisconnectCode = DisconnectReason.loggedOut;
  connectionState = 'logged_out';

  if (existingSock) {
    await detachAndCloseSocket(existingSock, 'logout');
  }

  logger.warn('WA_ADMIN_LOGOUT_COMPLETED — session is now logged_out; use POST /auth/reset to re-pair');
  return { state: connectionState };
}

/**
 * Explicitly reset invalid authentication credentials and reinitialize Baileys
 * to generate a fresh QR code. Must only be called from an authenticated admin route.
 */
export async function resetWhatsAppSession() {
  if (resetInProgress) {
    logger.warn('WA_RESET_SKIPPED | reset already in progress');
    return { success: false, inProgress: true, state: connectionState };
  }

  resetInProgress = true;
  connectionState = 'resetting';
  clearReconnectTimer();
  clearQrState();

  const existingSock = sock;
  sock = null;
  initInProgress = false;

  try {
    if (existingSock) {
      await detachAndCloseSocket(existingSock, 'end');
    }

    const clearedEntries = await clearAuthDirectoryContents();
    logger.warn({ clearedEntries, authDir: AUTH_DIR }, 'WA_AUTH_CREDENTIALS_RESET');

    reconnectAttempts = 0;
    lastDisconnectCode = null;
    shuttingDown = false;
    connectionState = 'disconnected';
    resetInProgress = false;

    await initializeWhatsApp(registeredCallbacks);

    return {
      success: true,
      clearedEntries,
      state: connectionState,
    };
  } catch (err) {
    resetInProgress = false;
    connectionState = 'disconnected';
    logger.error({ err: err.message }, 'WA_RESET_ERROR');
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Message sending
// ─────────────────────────────────────────────────────────────────────────────

export async function sendMessage(jid, message) {
  if (connectionState !== 'connected' || !sock) {
    const reason =
      connectionState === 'qr_pending'
        ? 'WhatsApp is not authenticated. Please scan the QR code.'
        : connectionState === 'logged_out'
        ? 'WhatsApp session is logged out. Re-authentication required.'
        : `WhatsApp is not connected (state: ${connectionState}).`;
    return { success: false, messageId: null, error: reason };
  }

  if (!isJidUser(jid)) {
    return {
      success: false,
      messageId: null,
      error: `Invalid recipient JID: "${jid}". Group JIDs are not supported.`,
    };
  }

  try {
    const result = await sock.sendMessage(jid, { text: message });
    const messageId = result?.key?.id || null;

    if (!messageId) {
      logger.warn({ jidHash: _hashJid(jid) }, 'WA_SEND_NO_MESSAGE_ID — message may have been sent');
    }

    logger.info({ jidHash: _hashJid(jid), messageId }, 'WA_MESSAGE_SENT');
    return { success: true, messageId, error: null };
  } catch (err) {
    logger.error({ jidHash: _hashJid(jid), err: err.message }, 'WA_SEND_ERROR');
    return {
      success: false,
      messageId: null,
      error: `Failed to send WhatsApp message: ${err.message}`,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Graceful shutdown (SIGTERM / SIGINT)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Close the WhatsApp socket cleanly during process shutdown.
 * IMPORTANT: Does NOT call sock.logout() so persisted credentials remain valid
 * across container restarts and deployments.
 */
export async function closeWhatsApp() {
  shuttingDown = true;
  clearReconnectTimer();
  clearQrState();

  const existingSock = sock;
  sock = null;
  initInProgress = false;

  if (existingSock) {
    await detachAndCloseSocket(existingSock, 'end');
  }

  connectionState = 'disconnected';
  logger.info('WA_CLOSED — socket closed cleanly (credentials preserved)');
}
