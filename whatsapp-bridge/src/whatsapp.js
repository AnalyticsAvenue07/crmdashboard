/**
 * whatsapp.js — WhatsApp connection management using @whiskeysockets/baileys.
 *
 * Responsibilities:
 *  - Initialize and maintain the Baileys socket.
 *  - Persist authentication state to AUTH_DIR (mounted Docker volume).
 *  - Handle reconnection on non-logout disconnections.
 *  - Expose connection state to HTTP routes.
 *  - Provide a safe sendMessage() function.
 *  - Prevent concurrent initialization attempts.
 *
 * Does NOT:
 *  - Log QR content, session tokens, or auth credentials.
 *  - Delete auth files on normal restarts.
 *  - Retry uncertain sends (callers must decide).
 */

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
import { forwardInboundMessage } from './inboundForwarder.js';

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const AUTH_DIR = process.env.WHATSAPP_AUTH_DIR
  || path.join(__dirname, '..', 'auth_data');

const RECONNECT_DELAY_MS = parseInt(process.env.RECONNECT_DELAY_MS || '5000', 10);
const MAX_RECONNECT_ATTEMPTS = parseInt(process.env.MAX_RECONNECT_ATTEMPTS || '10', 10);

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────

/** @type {'initializing'|'qr_pending'|'connecting'|'connected'|'disconnected'|'logged_out'} */
let connectionState = 'disconnected';

/** Current QR code string (terminal-renderable). Cleared once connected. */
let currentQr = null;

/** The active Baileys socket instance. */
let sock = null;

/** Whether an initialization is currently in progress. */
let initInProgress = false;

/** Reconnection attempt counter. */
let reconnectAttempts = 0;

/** Reconnection timer handle. */
let reconnectTimer = null;

/** Whether graceful shutdown has been requested. */
let shuttingDown = false;

// ─────────────────────────────────────────────────────────────────────────────
// State accessors
// ─────────────────────────────────────────────────────────────────────────────

export function getConnectionState() {
  return {
    state: connectionState,
    qrAvailable: connectionState === 'qr_pending' && currentQr !== null,
    connected: connectionState === 'connected',
    authenticated: connectionState === 'connected',
  };
}

/**
 * Return the current QR string for terminal display.
 * Returns null if no QR is available.
 */
export function getCurrentQr() {
  return currentQr;
}

// ─────────────────────────────────────────────────────────────────────────────
// Connection initialization
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Initialize the WhatsApp socket.
 * Safe to call multiple times — concurrent calls are deduplicated.
 *
 * @param {{ onQr?: (qr: string) => void }} [callbacks]
 */
export async function initializeWhatsApp(callbacks = {}) {
  if (shuttingDown) {
    logger.info('WA_INIT_SKIPPED | shutting down');
    return;
  }

  if (initInProgress) {
    logger.info('WA_INIT_SKIPPED | initialization already in progress');
    return;
  }

  initInProgress = true;
  connectionState = 'initializing';
  currentQr = null;

  try {
    logger.info({ authDir: AUTH_DIR }, 'WA_INIT_START');

    // Load (or create) multi-file auth state from the persistent volume
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

    // Fetch latest Baileys version
    const { version, isLatest } = await fetchLatestBaileysVersion();
    logger.info({ version, isLatest }, 'WA_BAILEYS_VERSION');

    // Create socket
    sock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      printQRInTerminal: false,  // We handle QR ourselves
      logger: logger.child({ module: 'baileys' }),
      // Browser identity visible in WhatsApp Linked Devices list
      browser: ['TeleCRM-Bridge', 'Chrome', '124.0.0'],
      // Disable unnecessary features for a send-only bridge
      syncFullHistory: false,
      getMessage: async () => undefined,
    });

    connectionState = 'connecting';

    // ── Credential persistence ──────────────────────────────────────────────
    sock.ev.on('creds.update', saveCreds);

    // ── Connection state management ─────────────────────────────────────────
    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        // New QR code generated — do NOT log the QR string itself
        currentQr = qr;
        connectionState = 'qr_pending';
        logger.info('WA_QR_GENERATED — scan with WhatsApp > Linked Devices');

        // Notify callback (e.g. to print in terminal for dev)
        if (typeof callbacks.onQr === 'function') {
          callbacks.onQr(qr);
        }
      }

      if (connection === 'close') {
        currentQr = null;
        const statusCode = lastDisconnect?.error
          ? new Boom(lastDisconnect.error).output.statusCode
          : null;

        const isLoggedOut = statusCode === DisconnectReason.loggedOut;

        logger.info(
          { statusCode, isLoggedOut },
          'WA_CONNECTION_CLOSED',
        );

        if (isLoggedOut) {
          connectionState = 'logged_out';
          sock = null;
          initInProgress = false;
          logger.warn('WA_LOGGED_OUT — auth credentials invalidated. Re-authentication required.');
          // Do NOT delete auth files — admin must decide to reset
          return;
        }

        connectionState = 'disconnected';
        sock = null;
        initInProgress = false;

        // Reconnect unless shutting down or max attempts exceeded
        if (!shuttingDown && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
          reconnectAttempts++;
          const delay = RECONNECT_DELAY_MS * Math.min(reconnectAttempts, 6);
          logger.info(
            { attempt: reconnectAttempts, delayMs: delay },
            'WA_RECONNECT_SCHEDULED',
          );
          reconnectTimer = setTimeout(() => initializeWhatsApp(callbacks), delay);
        } else if (!shuttingDown) {
          logger.error(
            { maxAttempts: MAX_RECONNECT_ATTEMPTS },
            'WA_RECONNECT_EXHAUSTED — manual restart required',
          );
        }
      }

      if (connection === 'open') {
        currentQr = null;
        connectionState = 'connected';
        reconnectAttempts = 0;
        logger.info('WA_CONNECTED — WhatsApp session is active');
      }
    });

    // ── Suppress irrelevant events for a send-only bridge ──────────────────
    // -- Incoming message handler (replaces send-only noop)
    // Listen for messages from leads and forward them to the FastAPI backend.
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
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
          const timestamp = msg.messageTimestamp ? (typeof msg.messageTimestamp === 'object' ? Number(msg.messageTimestamp.low || msg.messageTimestamp) : Number(msg.messageTimestamp)) : Math.floor(Date.now() / 1000);
          logger.info({ type: messageType, jidLen: remoteJid.length }, 'WA_INBOUND_MESSAGE');
          await forwardInboundMessage({ messageId, from: remoteJid, to: '', body, timestamp, messageType, fromMe: false, isGroup: false }).catch((err) => { logger.error({ err: err.message }, 'WA_INBOUND_FORWARD_ERROR'); });
        } catch (err) {
          logger.error({ err: err.message }, 'WA_INBOUND_HANDLER_ERROR');
        }
      }
    });

  } catch (err) {
    connectionState = 'disconnected';
    sock = null;
    initInProgress = false;
    logger.error({ err: err.message }, 'WA_INIT_ERROR');

    // Retry on init error
    if (!shuttingDown && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
      reconnectAttempts++;
      const delay = RECONNECT_DELAY_MS * Math.min(reconnectAttempts, 6);
      logger.info({ attempt: reconnectAttempts, delayMs: delay }, 'WA_INIT_RETRY_SCHEDULED');
      reconnectTimer = setTimeout(() => initializeWhatsApp(callbacks), delay);
    }
  } finally {
    initInProgress = false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Message sending
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Send a WhatsApp text message.
 *
 * @param {string} jid       — WhatsApp JID (e.g. "919876543210@s.whatsapp.net")
 * @param {string} message   — plain text message body
 * @returns {Promise<{ success: boolean, messageId: string|null, error: string|null }>}
 *
 * Never retries on failure — the caller (routes.js) decides retry policy.
 * Never returns success=true unless Baileys confirms message was accepted.
 */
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

  // Validate that the JID is a user JID (not a group)
  if (!isJidUser(jid)) {
    return {
      success: false,
      messageId: null,
      error: `Invalid recipient JID: "${jid}". Group JIDs are not supported.`,
    };
  }

  try {
    const result = await sock.sendMessage(jid, { text: message });

    // Extract message ID from the Baileys result
    const messageId = result?.key?.id || null;

    if (!messageId) {
      logger.warn({ jid: _hashJid(jid) }, 'WA_SEND_NO_MESSAGE_ID — message may have been sent');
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
// Graceful shutdown
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Close the WhatsApp socket cleanly.
 * Called during process SIGTERM / SIGINT.
 */
export async function closeWhatsApp() {
  shuttingDown = true;

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  if (sock) {
    try {
      sock.ev.removeAllListeners();
      await sock.logout();
    } catch {
      // Best-effort — socket may already be gone
    } finally {
      sock = null;
    }
  }

  connectionState = 'disconnected';
  logger.info('WA_CLOSED — socket shut down cleanly');
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Return a one-way hash of the JID for safe logging.
 * Never logs the actual phone number.
 */
import crypto from 'crypto';
function _hashJid(jid) {
  return crypto.createHash('sha256').update(jid).digest('hex').slice(0, 8);
}
