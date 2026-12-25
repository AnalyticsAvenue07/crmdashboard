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
  isPnUser,
  isLidUser,
  isHostedPnUser,
  isHostedLidUser,
  jidDecode,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import logger from './utils/logger.js';
import { isValidUserJid } from './utils/phone.js';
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
const INIT_READY_TIMEOUT_MS = parseInt(process.env.INIT_READY_TIMEOUT_MS || '15000', 10);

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

/** Whether Baileys reported pending offline notifications not yet flushed. */
let awaitingPendingNotifications = false;

/** Whether waiting for pending initialization notifications timed out. */
let initTimedOut = false;

/** Timer tracking pending initialization completion after socket open. */
let initReadyTimer = null;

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

function clearInitReadyTimer() {
  if (initReadyTimer) {
    clearTimeout(initReadyTimer);
    initReadyTimer = null;
  }
}

function resetInitReadinessState() {
  clearInitReadyTimer();
  awaitingPendingNotifications = false;
  initTimedOut = false;
}

function startInitReadyTimer() {
  clearInitReadyTimer();
  if (!awaitingPendingNotifications) return;
  initReadyTimer = setTimeout(() => {
    initReadyTimer = null;
    if (connectionState === 'connected' && awaitingPendingNotifications) {
      initTimedOut = true;
      logger.error(
        {
          stage: 'socket_init',
          timeoutMs: INIT_READY_TIMEOUT_MS,
          awaitingPendingNotifications: true,
        },
        'WA_INIT_NOTIFICATIONS_TIMEOUT — socket open but required initialization notifications have not completed',
      );
    }
  }, INIT_READY_TIMEOUT_MS);
  if (typeof initReadyTimer.unref === 'function') {
    initReadyTimer.unref();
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

const WS_OPEN_STATE = 1;

/**
 * Inspect the active socket's underlying WebSocket and initialization readiness.
 * Real Baileys WebSocketClient exposes `sock.ws.isOpen` (with raw `readyState`
 * nested at `sock.ws.socket.readyState`). Minimal unit-test mocks may provide
 * `sock.ws.readyState` directly or omit both.
 */
function getSocketReadiness() {
  const hasSocket = sock !== null;
  const wsIsOpenProp = sock?.ws?.isOpen;
  const rawReadyState = typeof sock?.ws?.socket?.readyState === 'number'
    ? sock.ws.socket.readyState
    : sock?.ws?.readyState;
  const wsReadyState = typeof rawReadyState === 'number' ? rawReadyState : null;

  let socketOpen = false;
  if (hasSocket) {
    if (typeof wsIsOpenProp === 'boolean' && wsReadyState !== null) {
      socketOpen = wsIsOpenProp && wsReadyState === WS_OPEN_STATE;
    } else if (typeof wsIsOpenProp === 'boolean') {
      socketOpen = wsIsOpenProp;
    } else if (wsReadyState !== null) {
      socketOpen = wsReadyState === WS_OPEN_STATE;
    } else {
      socketOpen = true;
    }
  }

  const hasAuthUser = !sock?.user || Boolean(sock.user.id);
  const authenticated = connectionState === 'connected' && hasAuthUser;
  const initReady = !awaitingPendingNotifications;
  const socketReady = authenticated && socketOpen && initReady;

  return {
    hasSocket,
    wsReadyState,
    socketOpen,
    authenticated,
    pendingNotifications: awaitingPendingNotifications,
    initReady,
    initTimedOut,
    socketReady,
  };
}

/**
 * Safely inspect metadata about our own device identity without exposing phone
 * numbers, JIDs, keys, or credentials.
 */
function getSafeOwnIdentityMeta() {
  const meId = sock?.user?.id;
  let meDevice = null;
  if (meId && typeof jidDecode === 'function') {
    try {
      meDevice = jidDecode(meId)?.device ?? null;
    } catch {
      meDevice = null;
    }
  }
  return {
    hasMeId: Boolean(meId),
    meDevice,
    meHasLid: Boolean(sock?.user?.lid),
  };
}

/**
 * Return true when `value` is a valid Baileys 7.x PN or LID user JID
 * (replacing the removed `isJidUser` helper from Baileys 6.x).
 */
export function isSupportedUserJid(jid) {
  if (typeof jid !== 'string' || !jid) return false;
  return Boolean(
    isPnUser(jid)
    || isLidUser(jid)
    || isHostedPnUser(jid)
    || isHostedLidUser(jid),
  );
}

function isPnOrHostedPn(jid) {
  return typeof jid === 'string' && Boolean(isPnUser(jid) || isHostedPnUser(jid));
}

function isLidOrHostedLid(jid) {
  return typeof jid === 'string' && Boolean(isLidUser(jid) || isHostedLidUser(jid));
}

/**
 * Resolve a PN JID to its mapped LID via Baileys 7.3.0's supported
 * `signalRepository.lidMapping` interface. Never fabricates a LID and
 * returns `null` when unavailable or if the mapping store throws.
 *
 * @param {object|null} targetSock
 * @param {string} pnJid
 * @param {{ useUSync?: boolean }} [options]
 * @returns {Promise<string|null>}
 */
export async function resolveLidForPn(targetSock, pnJid, options = { useUSync: false }) {
  if (!isPnOrHostedPn(pnJid)) return null;
  const lidMapping = targetSock?.signalRepository?.lidMapping;
  if (typeof lidMapping?.getLIDForPN !== 'function') return null;
  try {
    const mapped = await lidMapping.getLIDForPN(pnJid, options);
    return isLidOrHostedLid(mapped) ? mapped : null;
  } catch (err) {
    logger.warn(
      { jidHash: _hashJid(pnJid), stage: 'lid_mapping', err: err?.message },
      'WA_LID_LOOKUP_FAILED',
    );
    return null;
  }
}

/**
 * Resolve a LID JID to its cached/stored PN JID via Baileys 7.3.0's supported
 * `signalRepository.lidMapping` interface. Note that reverse lookup only
 * succeeds when Baileys has already stored the mapping locally.
 *
 * @param {object|null} targetSock
 * @param {string} lidJid
 * @returns {Promise<string|null>}
 */
export async function resolvePnForLid(targetSock, lidJid) {
  if (!isLidOrHostedLid(lidJid)) return null;
  const lidMapping = targetSock?.signalRepository?.lidMapping;
  if (typeof lidMapping?.getPNForLID !== 'function') return null;
  try {
    const mapped = await lidMapping.getPNForLID(lidJid);
    return isPnOrHostedPn(mapped) ? mapped : null;
  } catch (err) {
    logger.warn(
      { jidHash: _hashJid(lidJid), stage: 'lid_mapping', err: err?.message },
      'WA_PN_LOOKUP_FAILED',
    );
    return null;
  }
}

/**
 * Inspect whether Signal session files exist on disk using metadata only.
 * Never reads file contents, cryptographic keys, JIDs, or phone numbers.
 *
 * Baileys 7.3.0 encodes LID Signal sessions with domain suffix `_1`
 * (`session-<lidUser>_1.<device>.json`) and hosted LID sessions with `_129`.
 */
async function getSafeSessionFileMeta(pnJid, lidJid) {
  const empty = {
    recipientPnSessionCount: null,
    recipientLidSessionCount: null,
    mePnSessionCount: null,
    meLidSessionCount: null,
  };
  if (typeof jidDecode !== 'function') return empty;

  const extractDecoded = (value) => {
    if (!value || typeof value !== 'string') return null;
    try {
      const decoded = jidDecode(value);
      return decoded?.user ? decoded : null;
    } catch {
      return null;
    }
  };

  const countForDecoded = (entries, decoded, { isLid = false } = {}) => {
    if (!decoded?.user) return null;
    const domainSuffix = isLid
      ? (decoded.server === 'hosted.lid' ? '_129' : '_1')
      : (decoded.server === 'hosted' ? '_128' : '');
    const primaryPrefix = `session-${decoded.user}${domainSuffix}.`;
    const legacyPrefix = isLid ? `session-${decoded.user}.` : null;
    return entries.filter((name) => {
      if (!name.endsWith('.json')) return false;
      if (name.startsWith(primaryPrefix)) return true;
      if (legacyPrefix && name.startsWith(legacyPrefix)) return true;
      return false;
    }).length;
  };

  const pnDecoded = extractDecoded(pnJid);
  const lidDecoded = extractDecoded(lidJid);
  const mePnDecoded = extractDecoded(sock?.user?.id);
  const meLidDecoded = extractDecoded(sock?.user?.lid);

  try {
    const entries = await fs.readdir(AUTH_DIR);
    return {
      recipientPnSessionCount: countForDecoded(entries, pnDecoded, { isLid: isLidOrHostedLid(pnJid) }),
      recipientLidSessionCount: countForDecoded(entries, lidDecoded, { isLid: true }),
      mePnSessionCount: countForDecoded(entries, mePnDecoded, { isLid: isLidOrHostedLid(sock?.user?.id) }),
      meLidSessionCount: countForDecoded(entries, meLidDecoded, { isLid: true }),
    };
  } catch {
    return empty;
  }
}

/**
 * Identify which outbound/lifecycle stage threw an error using stack frames.
 */
export function detectSendStage(err, fallbackStage = 'send_message') {
  const stack = typeof err?.stack === 'string' ? err.stack : '';
  if (/onWhatsApp|USyncContactProtocol/.test(stack)) {
    return 'recipient_lookup';
  }
  if (/getUSyncDevices|USyncDeviceProtocol|executeUSyncQuery/.test(stack)) {
    return 'device_discovery';
  }
  if (/assertSessions|parseAndInjectE2ESessions|injectE2ESession|libsignal/.test(stack)) {
    return 'session_lookup';
  }
  if (/waitForSocketOpen|validateConnection|executeInitQueries|uploadPreKeys/.test(stack)) {
    return 'socket_init';
  }
  return fallbackStage;
}

/**
 * Extract safe diagnostic fields from a Baileys/Boom error without exposing
 * credentials, message contents, raw JIDs, or session keys.
 */
export function extractSafeErrorDetails(err) {
  if (!err) {
    return {
      errName: 'UnknownError',
      errMessage: 'Unknown error',
      isBoom: false,
      boomStatusCode: null,
      errData: null,
      stack: null,
    };
  }

  const errName = typeof err.name === 'string' ? err.name : typeof err;
  const rawMessage = typeof err.message === 'string'
    ? err.message
    : typeof err.output?.payload?.message === 'string'
    ? err.output.payload.message
    : typeof err.output?.payload?.error === 'string'
    ? err.output.payload.error
    : typeof err === 'object'
    ? 'Unknown error'
    : String(err);
  const errMessage = rawMessage.slice(0, 300);
  const isBoom = Boolean(err.isBoom);
  const boomStatusCode = typeof err.output?.statusCode === 'number'
    ? err.output.statusCode
    : null;

  let errData = null;
  if (
    typeof err.data === 'number'
    || typeof err.data === 'string'
    || typeof err.data === 'boolean'
  ) {
    errData = typeof err.data === 'string' ? err.data.slice(0, 120) : err.data;
  } else if (err.data && typeof err.data === 'object') {
    const safeObj = {};
    for (const key of ['code', 'status', 'statusCode', 'text', 'reason', 'tag']) {
      const val = err.data[key];
      if (typeof val === 'number' || typeof val === 'string' || typeof val === 'boolean') {
        safeObj[key] = typeof val === 'string' ? val.slice(0, 120) : val;
      }
    }
    if (Object.keys(safeObj).length > 0) {
      errData = safeObj;
    }
  }

  const stack = typeof err.stack === 'string'
    ? err.stack.split('\n').slice(0, 6).join('\n').slice(0, 800)
    : null;

  return { errName, errMessage, isBoom, boomStatusCode, errData, stack };
}

/**
 * Map a Baileys send error to an HTTP status code, category, and stage so the
 * backend can distinguish recipient lookup, device discovery, session lookup,
 * unavailable sockets, rate limits, and genuinely unknown delivery outcomes.
 */
export function classifySendError(err, fallbackStage = 'send_message') {
  const details = extractSafeErrorDetails(err);
  const stage = detectSendStage(err, fallbackStage);
  const msg = details.errMessage.toLowerCase();
  const dataCode = typeof details.errData === 'number'
    ? details.errData
    : (typeof details.errData?.code === 'number' ? details.errData.code : null);
  const boomCode = details.boomStatusCode;
  // Baileys assertNodeErrorFree passes `{ data: +errNode.attrs.code }` to Boom,
  // leaving boom.output.statusCode at Boom's default 500. Prefer explicit dataCode
  // when boomCode is missing or defaulted to 500.
  const effectiveCode = dataCode && (!boomCode || boomCode === 500)
    ? dataCode
    : (boomCode || dataCode || null);

  if (
    effectiveCode === 429
    || /rate[- ]?limit|overlimit|too many requests/.test(msg)
  ) {
    return { httpStatus: 429, errorCategory: 'rate_limit', code: effectiveCode || 429, stage, details };
  }

  if (
    effectiveCode === 401
    || effectiveCode === 428
    || effectiveCode === 503
    || effectiveCode === 515
    || /connection closed|not connected|not authenticated|logged out|stream errored|restart required/.test(msg)
  ) {
    return { httpStatus: 503, errorCategory: 'unavailable', code: effectiveCode || 503, stage, details };
  }

  if (
    effectiveCode === 408
    || /timed? ?out|timeout/.test(msg)
  ) {
    // Timeouts during pre-send lookup/init cannot have delivered a message.
    const isPreSendStage = stage === 'recipient_lookup' || stage === 'device_discovery' || stage === 'socket_init';
    return {
      httpStatus: isPreSendStage ? 503 : 504,
      errorCategory: isPreSendStage ? 'unavailable' : 'unknown',
      code: effectiveCode || 408,
      stage,
      details,
    };
  }

  if (
    effectiveCode === 400
    || effectiveCode === 404
    || effectiveCode === 406
    || effectiveCode === 422
    || /bad-request|item-not-found|not-acceptable|invalid (recipient|jid)|not registered/.test(msg)
  ) {
    let errorCategory = 'bad_request';
    if (effectiveCode === 404 || /item-not-found|not registered|invalid (recipient|jid)/.test(msg)) {
      errorCategory = 'invalid_recipient';
    } else if (stage === 'recipient_lookup') {
      errorCategory = 'recipient_lookup_failed';
    } else if (stage === 'device_discovery') {
      errorCategory = 'device_discovery_failed';
    } else if (stage === 'session_lookup') {
      errorCategory = 'session_lookup_failed';
    }
    return { httpStatus: 400, errorCategory, code: effectiveCode || 400, stage, details };
  }

  return { httpStatus: 500, errorCategory: 'unknown', code: effectiveCode, stage, details };
}

// ─────────────────────────────────────────────────────────────────────────────
// State accessors
// ─────────────────────────────────────────────────────────────────────────────

export function getConnectionState() {
  const hasQr = connectionState === 'qr_pending' && currentQr !== null;
  const expired = hasQr && isQrExpired();
  const qrAvailable = hasQr && !expired;
  const {
    socketReady,
    authenticated,
    wsReadyState,
    pendingNotifications,
    initReady,
    initTimedOut: timedOut,
  } = getSocketReadiness();

  return {
    state: connectionState,
    qrAvailable,
    qrExpired: expired,
    qrGeneratedAt: qrGeneratedAt ? new Date(qrGeneratedAt).toISOString() : null,
    qrExpiresAt: qrGeneratedAt ? new Date(qrGeneratedAt + QR_EXPIRATION_MS).toISOString() : null,
    connected: socketReady,
    authenticated,
    socketReady,
    wsReadyState,
    pendingNotifications,
    initReady,
    initTimedOut: timedOut,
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
  resetInitReadinessState();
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

      const { connection, lastDisconnect, qr, receivedPendingNotifications } = update;

      if (typeof receivedPendingNotifications === 'boolean') {
        if (receivedPendingNotifications === false) {
          awaitingPendingNotifications = true;
          initTimedOut = false;
          if (connectionState === 'connected') {
            startInitReadyTimer();
          }
          logger.info({ stage: 'socket_init' }, 'WA_INIT_PENDING_NOTIFICATIONS');
        } else {
          awaitingPendingNotifications = false;
          initTimedOut = false;
          clearInitReadyTimer();
          logger.info({ stage: 'socket_init' }, 'WA_INIT_NOTIFICATIONS_COMPLETE');
        }
      }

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
        resetInitReadinessState();

        const statusCode = lastDisconnect?.error?.output?.statusCode
          ?? (lastDisconnect?.error ? new Boom(lastDisconnect.error).output?.statusCode : null)
          ?? null;
        lastDisconnectCode = statusCode;

        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const isRestartRequired = statusCode === DisconnectReason.restartRequired;

        const disconnectErrDetails = extractSafeErrorDetails(lastDisconnect?.error);
        logger.info(
          {
            statusCode,
            isLoggedOut,
            isRestartRequired,
            errName: disconnectErrDetails.errName,
            errMessage: disconnectErrDetails.errMessage,
            errData: disconnectErrDetails.errData,
          },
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
        if (awaitingPendingNotifications) {
          startInitReadyTimer();
        }
        logger.info(
          {
            ...getSafeOwnIdentityMeta(),
            awaitingPendingNotifications,
          },
          'WA_CONNECTED — WhatsApp session is active',
        );
      }
    });

    // ── Incoming message handler ────────────────────────────────────────────
    currentSock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (sock !== currentSock) return;
      if (type !== 'notify') return;
      for (const msg of messages) {
        try {
          if (msg.key?.fromMe) continue;
          const rawRemoteJid = msg.key?.remoteJid || '';
          if (rawRemoteJid.endsWith('@g.us')) continue;
          let remoteJid = rawRemoteJid;
          if (isLidOrHostedLid(rawRemoteJid)) {
            const altJid = msg.key?.remoteJidAlt;
            if (isPnOrHostedPn(altJid)) {
              remoteJid = altJid;
            } else {
              const mappedPn = await resolvePnForLid(currentSock, rawRemoteJid);
              if (mappedPn) {
                remoteJid = mappedPn;
              }
            }
          }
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
    resetInitReadinessState();
    connectionState = 'disconnected';
    sock = null;
    initInProgress = false;
    const errDetails = extractSafeErrorDetails(err);
    const isTimeout = /timed? ?out|timeout/i.test(errDetails.errMessage);
    logger.error(
      {
        stage: 'socket_init',
        isTimeout,
        err: errDetails.errMessage,
        errName: errDetails.errName,
        isBoom: errDetails.isBoom,
        boomStatusCode: errDetails.boomStatusCode,
        errData: errDetails.errData,
      },
      isTimeout ? 'WA_INIT_TIMEOUT' : 'WA_INIT_ERROR',
    );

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
  resetInitReadinessState();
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
  resetInitReadinessState();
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
  const readiness = getSocketReadiness();
  if (connectionState !== 'connected' || !sock || !readiness.socketReady) {
    const reason =
      connectionState === 'qr_pending'
        ? 'WhatsApp is not authenticated. Please scan the QR code.'
        : connectionState === 'logged_out'
        ? 'WhatsApp session is logged out. Re-authentication required.'
        : !readiness.authenticated && connectionState === 'connected'
        ? 'WhatsApp session is authenticated state mismatch — socket user is not ready.'
        : readiness.pendingNotifications && connectionState === 'connected'
        ? (
          readiness.initTimedOut
            ? 'WhatsApp initialization timed out waiting for pending notifications. Connection is degraded.'
            : 'WhatsApp is still finishing connection initialization. Please retry shortly.'
        )
        : !readiness.socketOpen && connectionState === 'connected'
        ? `WhatsApp socket is not open (wsReadyState: ${readiness.wsReadyState}).`
        : `WhatsApp is not connected (state: ${connectionState}).`;
    return {
      success: false,
      messageId: null,
      error: reason,
      errorCategory: readiness.initTimedOut ? 'init_timeout' : 'unavailable',
      stage: 'socket_init',
      httpStatus: 503,
    };
  }

  if (!isPnUser(jid) || !isValidUserJid(jid)) {
    return {
      success: false,
      messageId: null,
      error: 'Invalid recipient JID format. Only individual WhatsApp user numbers are supported.',
      errorCategory: 'invalid_recipient',
      stage: 'recipient_lookup',
      httpStatus: 400,
    };
  }

  const trimmedMessage = typeof message === 'string' ? message.trim() : '';
  if (!trimmedMessage) {
    return {
      success: false,
      messageId: null,
      error: 'Message body cannot be empty.',
      errorCategory: 'bad_request',
      stage: 'send_message',
      httpStatus: 400,
    };
  }

  const jidHash = _hashJid(jid);
  let resolvedJid = jid;
  let resolvedLid = null;
  let recipientVerified = false;

  // Verify recipient registration and resolve canonical WhatsApp JID via onWhatsApp()
  if (typeof sock.onWhatsApp === 'function') {
    logger.info({ jidHash, stage: 'recipient_lookup' }, 'WA_RECIPIENT_LOOKUP_START');
    let lookupResults;
    try {
      lookupResults = await sock.onWhatsApp(jid);
    } catch (err) {
      const { httpStatus, errorCategory, code, stage, details } = classifySendError(err, 'recipient_lookup');
      logger.error(
        {
          jidHash,
          stage,
          errorCategory,
          httpStatus,
          code,
          err: details.errMessage,
          errName: details.errName,
          isBoom: details.isBoom,
          boomStatusCode: details.boomStatusCode,
          errData: details.errData,
          stack: details.stack,
          ...getSafeOwnIdentityMeta(),
        },
        'WA_RECIPIENT_LOOKUP_ERROR',
      );
      const codeSuffix = code ? ` (code: ${code})` : '';
      return {
        success: false,
        messageId: null,
        error: `Failed to verify recipient on WhatsApp: ${details.errMessage}${codeSuffix}`,
        errorCategory,
        stage,
        httpStatus,
      };
    }

    if (!Array.isArray(lookupResults)) {
      logger.warn({ jidHash, stage: 'recipient_lookup' }, 'WA_RECIPIENT_UNRESOLVABLE');
      return {
        success: false,
        messageId: null,
        error: 'Recipient WhatsApp account could not be resolved.',
        errorCategory: 'recipient_unresolvable',
        stage: 'recipient_lookup',
        httpStatus: 400,
      };
    }

    const match = lookupResults.find((entry) => entry && entry.exists);
    if (!match) {
      logger.warn({ jidHash, stage: 'recipient_lookup' }, 'WA_RECIPIENT_NOT_REGISTERED');
      return {
        success: false,
        messageId: null,
        error: 'Recipient phone number is not registered on WhatsApp.',
        errorCategory: 'recipient_not_registered',
        stage: 'recipient_lookup',
        httpStatus: 404,
      };
    }

    const isValidResolvedPn = Boolean(match.jid && isPnUser(match.jid) && isValidUserJid(match.jid));
    const isValidResolvedLid = Boolean(match.jid && isLidUser(match.jid) && jidDecode(match.jid)?.user);
    if (!isValidResolvedPn && !isValidResolvedLid) {
      logger.warn(
        {
          jidHash,
          stage: 'recipient_lookup',
          hasResolvedJid: Boolean(match.jid),
          resolvedIsSupportedUserJid: Boolean(match.jid && isSupportedUserJid(match.jid)),
        },
        'WA_RECIPIENT_INVALID_RESOLVED_JID',
      );
      return {
        success: false,
        messageId: null,
        error: 'Resolved WhatsApp recipient identifier is invalid.',
        errorCategory: 'invalid_recipient',
        stage: 'recipient_lookup',
        httpStatus: 400,
      };
    }

    resolvedJid = match.jid;
    // In Baileys 7.3.0 onWhatsApp() does NOT return `lid`. Query the supported
    // signalRepository.lidMapping interface locally (non-mutating, no extra USync
    // round-trip; sendMessage/assertSessions handles USync fetch on cache miss).
    if (isValidResolvedLid) {
      resolvedLid = resolvedJid;
    } else {
      resolvedLid = await resolveLidForPn(sock, resolvedJid, { useUSync: false });
    }
    recipientVerified = true;
    logger.info(
      {
        jidHash,
        resolvedJidHash: _hashJid(resolvedJid),
        resolvedMatchesInput: resolvedJid === jid,
        hasLid: Boolean(resolvedLid),
        addressingMode: isLidOrHostedLid(resolvedJid) ? 'lid' : 'pn',
        stage: 'recipient_lookup',
      },
      'WA_RECIPIENT_RESOLVED',
    );
  }

  // If onWhatsApp is unavailable (e.g. minimal mocks), still attempt local LID
  // resolution for diagnostic metadata without altering the validated target JID.
  if (!recipientVerified && !resolvedLid) {
    resolvedLid = await resolveLidForPn(sock, resolvedJid, { useUSync: false });
  }

  try {
    // Pass the canonical validated JID to Baileys 7.3.0 so own-identity
    // addressing (meId vs meLid), device discovery, and Signal LID session
    // resolution stay internally consistent.
    const result = await sock.sendMessage(resolvedJid, { text: trimmedMessage });
    const messageId = result?.key?.id || null;

    if (!messageId) {
      logger.warn({ jidHash, resolvedJidHash: _hashJid(resolvedJid) }, 'WA_SEND_NO_MESSAGE_ID — message may have been sent');
    }

    logger.info(
      {
        jidHash,
        resolvedJidHash: _hashJid(resolvedJid),
        recipientVerified,
        hasLid: Boolean(resolvedLid),
        addressingMode: isLidOrHostedLid(resolvedJid) ? 'lid' : 'pn',
        messageId,
      },
      'WA_MESSAGE_SENT',
    );
    return {
      success: true,
      messageId,
      error: null,
      errorCategory: null,
      stage: 'send_message',
      httpStatus: 200,
    };
  } catch (err) {
    const { httpStatus, errorCategory, code, stage, details } = classifySendError(err, 'send_message');
    const sessionPnJid = isLidOrHostedLid(resolvedJid) ? await resolvePnForLid(sock, resolvedJid) : resolvedJid;
    const sessionMeta = stage === 'session_lookup'
      ? await getSafeSessionFileMeta(sessionPnJid, resolvedLid)
      : {};
    logger.error(
      {
        jidHash,
        resolvedJidHash: _hashJid(resolvedJid),
        resolvedMatchesInput: resolvedJid === jid,
        recipientVerified,
        hasLid: Boolean(resolvedLid),
        addressingMode: isLidOrHostedLid(resolvedJid) ? 'lid' : 'pn',
        stage,
        err: details.errMessage,
        errName: details.errName,
        isBoom: details.isBoom,
        boomStatusCode: details.boomStatusCode,
        errData: details.errData,
        errorCategory,
        httpStatus,
        code,
        stack: details.stack,
        ...getSafeOwnIdentityMeta(),
        ...sessionMeta,
      },
      'WA_SEND_ERROR',
    );
    const codeSuffix = code ? ` (code: ${code})` : '';
    return {
      success: false,
      messageId: null,
      error: `Failed to send WhatsApp message: ${details.errMessage}${codeSuffix}`,
      errorCategory,
      stage,
      httpStatus,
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
  resetInitReadinessState();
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
