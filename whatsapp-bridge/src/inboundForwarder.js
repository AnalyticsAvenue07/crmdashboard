/**
 * inboundForwarder.js — forwards incoming WhatsApp messages to the FastAPI backend.
 *
 * The backend exposes POST /api/communicate/inbound/whatsapp which is protected
 * by the INBOUND_WEBHOOK_SECRET header.  This module is the only place in the
 * bridge that calls back to the backend; all other routes are server-to-bridge.
 *
 * Security:
 *   - INBOUND_WEBHOOK_SECRET is never logged.
 *   - No PII (JIDs, phone numbers) is logged; only hashed digests.
 *   - The forward is fire-and-forget: a backend error does not crash the bridge.
 *
 * Configuration (environment variables):
 *   BACKEND_INBOUND_URL        — full URL of the inbound webhook endpoint
 *                                Default: http://backend:8000/api/communicate/inbound/whatsapp
 *   INBOUND_WEBHOOK_SECRET     — shared secret (must match backend's INBOUND_WEBHOOK_SECRET)
 *   INBOUND_FORWARD_TIMEOUT_MS — HTTP timeout in ms (default: 10000)
 */

import crypto from 'crypto';
import logger from './utils/logger.js';

const BACKEND_INBOUND_URL = (
  process.env.BACKEND_INBOUND_URL
  || 'http://backend:8000/api/communicate/inbound/whatsapp'
);

const INBOUND_WEBHOOK_SECRET = process.env.INBOUND_WEBHOOK_SECRET || '';
const TIMEOUT_MS = parseInt(process.env.INBOUND_FORWARD_TIMEOUT_MS || '10000', 10);

/**
 * One-way hash for safe logging of a JID/phone string.
 * @param {string} value
 * @returns {string}
 */
function hashValue(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 8);
}

/**
 * Forward an inbound WhatsApp message to the FastAPI backend.
 *
 * @param {{
 *   messageId: string,
 *   from: string,
 *   to: string,
 *   body: string,
 *   timestamp: number,
 *   messageType: string,
 *   fromMe: boolean,
 *   isGroup: boolean,
 *   metadata?: object
 * }} payload
 *
 * @returns {Promise<void>}  Always resolves — never rejects.
 */
export async function forwardInboundMessage(payload) {
  if (!INBOUND_WEBHOOK_SECRET) {
    // Secret not configured — inbound tracking is disabled.
    // Log at debug level only so production logs are not flooded.
    logger.debug('WA_INBOUND_FORWARD_SKIPPED | INBOUND_WEBHOOK_SECRET not set');
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    'X-Inbound-Secret': INBOUND_WEBHOOK_SECRET,
  };

  const body = JSON.stringify(payload);

  logger.debug(
    { fromHash: hashValue(payload.from), type: payload.messageType },
    'WA_INBOUND_FORWARD_ATTEMPT',
  );

  // Use a native fetch with AbortController for timeout (Node 18+)
  // Fallback to a simple import of node-fetch if needed.
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(BACKEND_INBOUND_URL, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      logger.warn(
        { status: response.status, detail: text.slice(0, 200) },
        'WA_INBOUND_FORWARD_HTTP_ERROR',
      );
    } else {
      logger.info(
        { status: response.status },
        'WA_INBOUND_FORWARDED_OK',
      );
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      logger.error({ timeoutMs: TIMEOUT_MS }, 'WA_INBOUND_FORWARD_TIMEOUT');
    } else {
      logger.error({ err: err.message }, 'WA_INBOUND_FORWARD_NETWORK_ERROR');
    }
  } finally {
    clearTimeout(timeoutId);
  }
}
