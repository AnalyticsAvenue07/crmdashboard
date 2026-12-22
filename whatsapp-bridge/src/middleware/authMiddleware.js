/**
 * authMiddleware.js — API-key authentication middleware.
 *
 * Reads BRIDGE_API_KEY from environment. If no key is configured the middleware
 * logs a warning and passes through (bridge is then accessible without auth —
 * acceptable only when fully isolated behind the Docker network with no public
 * port exposure).
 *
 * The FastAPI backend sends the key as:
 *   Authorization: Bearer <key>
 *
 * This middleware accepts both formats:
 *   Authorization: Bearer <key>
 *   X-Api-Key: <key>
 *
 * Comparison uses a constant-time check to prevent timing attacks.
 */
import crypto from 'crypto';
import logger from '../utils/logger.js';

const CONFIGURED_KEY = process.env.BRIDGE_API_KEY || '';

/**
 * Constant-time string comparison.
 * Returns true only when both strings are identical.
 */
function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) {
    // Still run timingSafeEqual on equal-length buffers to avoid leaking length
    crypto.timingSafeEqual(Buffer.from(a), Buffer.from(a));
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/**
 * Extract the bearer token or raw API key from the request headers.
 */
function extractKey(req) {
  const authHeader = req.headers['authorization'] || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  // Also accept X-Api-Key header for flexibility
  return (req.headers['x-api-key'] || '').trim();
}

/**
 * Express middleware factory.
 *
 * @param {{ requireAuth?: boolean }} options
 *   requireAuth — if false, skip auth even when a key is configured (for /health only).
 * @returns {import('express').RequestHandler}
 */
export function requireApiKey({ requireAuth = true } = {}) {
  return (req, res, next) => {
    // Health endpoint: never block, even when auth is configured
    if (!requireAuth) return next();

    const configuredKey = process.env.BRIDGE_API_KEY || CONFIGURED_KEY;

    if (!configuredKey) {
      if (process.env.NODE_ENV === 'production') {
        logger.error({ path: req.path }, 'BRIDGE_AUTH_UNCONFIGURED — denying access in production');
        return res.status(503).json({
          success: false,
          error: 'Bridge API authentication is not configured.',
        });
      }
      // Non-production fallback (only when isolated locally)
      logger.warn({ path: req.path }, 'BRIDGE_NO_AUTH_KEY — running without API key authentication');
      return next();
    }

    const presented = extractKey(req);
    if (!presented) {
      logger.warn({ path: req.path }, 'AUTH_MISSING — no API key presented');
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }

    if (!safeCompare(presented, configuredKey)) {
      logger.warn({ path: req.path }, 'AUTH_FAILED — invalid API key');
      return res.status(401).json({ success: false, error: 'Invalid API key.' });
    }

    next();
  };
}
