/**
 * server.js — Express HTTP server entry point.
 *
 * Initializes:
 *  1. Express app with security middleware
 *  2. WhatsApp Baileys connection
 *  3. Routes
 *  4. Graceful shutdown handlers
 *
 * Internal port: 3001 (Docker-internal only, never exposed to public internet).
 */

import express from 'express';
import { createServer } from 'http';
import qrcodeTerminal from 'qrcode-terminal';
import logger from './utils/logger.js';
import routes from './routes.js';
import { initializeWhatsApp, closeWhatsApp } from './whatsapp.js';

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT || '3001', 10);
const HOST = process.env.HOST || '0.0.0.0';  // Bind to all interfaces (Docker networking)
const REQUEST_TIMEOUT_MS = parseInt(process.env.REQUEST_TIMEOUT_MS || '35000', 10);
const MAX_BODY_SIZE = process.env.MAX_BODY_SIZE || '64kb';

// ─────────────────────────────────────────────────────────────────────────────
// Express application
// ─────────────────────────────────────────────────────────────────────────────

const app = express();

// ── Security & parsing middleware ─────────────────────────────────────────────

// Body size limit
app.use(express.json({ limit: MAX_BODY_SIZE }));
app.use(express.urlencoded({ extended: false, limit: MAX_BODY_SIZE }));

// Remove fingerprinting headers
app.disable('x-powered-by');

// Set request timeout to prevent hanging connections
app.use((req, res, next) => {
  res.setTimeout(REQUEST_TIMEOUT_MS, () => {
    logger.warn({ path: req.path }, 'REQUEST_TIMEOUT');
    if (!res.headersSent) {
      res.status(503).json({ success: false, error: 'Request timed out.' });
    }
  });
  next();
});

// Reject requests with invalid Content-Type when a request body is present
app.use((req, res, next) => {
  if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
    const contentLength = parseInt(req.headers['content-length'] || '0', 10);
    const hasBody = contentLength > 0 || Boolean(req.headers['transfer-encoding']);
    if (hasBody) {
      const ct = req.headers['content-type'] || '';
      if (!ct.includes('application/json') && !ct.includes('application/x-www-form-urlencoded')) {
        return res.status(415).json({
          success: false,
          error: 'Content-Type must be application/json.',
        });
      }
    }
  }
  next();
});

// ── Routes ────────────────────────────────────────────────────────────────────

app.use('/', routes);

// ── 404 handler ───────────────────────────────────────────────────────────────

app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Endpoint not found.' });
});

// ── Global error handler ──────────────────────────────────────────────────────

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  logger.error({ err: err.message, path: req.path }, 'UNHANDLED_ERROR');
  // Never expose stack traces or internal details to callers
  res.status(500).json({ success: false, error: 'Internal server error.' });
});

// ─────────────────────────────────────────────────────────────────────────────
// HTTP server
// ─────────────────────────────────────────────────────────────────────────────

const server = createServer(app);

// ─────────────────────────────────────────────────────────────────────────────
// Startup
// ─────────────────────────────────────────────────────────────────────────────

async function start() {
  // Start HTTP server first — makes health endpoint available immediately
  await new Promise((resolve, reject) => {
    server.listen(PORT, HOST, () => {
      logger.info({ host: HOST, port: PORT }, 'BRIDGE_HTTP_STARTED');
      resolve();
    });
    server.on('error', reject);
  });

  // Initialize WhatsApp connection in background
  // The bridge remains available for health checks while WhatsApp connects
  initializeWhatsApp({
    onQr: (qr) => {
      // Never log raw QR content in production logs.
      // Terminal rendering is strictly opt-in for local dev via PRINT_QR_IN_LOGS=true.
      logger.info('WA_QR_READY — retrieve via authenticated GET /auth/qr');
      if (process.env.PRINT_QR_IN_LOGS === 'true') {
        qrcodeTerminal.generate(qr, { small: true });
      }
    },
  }).catch((err) => {
    logger.error({ err: err.message }, 'WA_INIT_FAILED — service still running for health checks');
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Graceful shutdown
// ─────────────────────────────────────────────────────────────────────────────

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info({ signal }, 'SHUTDOWN_INITIATED');

  // Stop accepting new connections
  server.close(() => {
    logger.info('HTTP_SERVER_CLOSED');
  });

  // Close WhatsApp socket cleanly
  try {
    await closeWhatsApp();
  } catch (err) {
    logger.error({ err: err.message }, 'SHUTDOWN_WA_CLOSE_ERROR');
  }

  logger.info('BRIDGE_STOPPED');
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Unhandled rejection safety net
process.on('unhandledRejection', (reason) => {
  logger.error({ reason: String(reason) }, 'UNHANDLED_REJECTION');
});

process.on('uncaughtException', (err) => {
  logger.error({ err: err.message }, 'UNCAUGHT_EXCEPTION');
  shutdown('uncaughtException');
});

// ─────────────────────────────────────────────────────────────────────────────
// Run
// ─────────────────────────────────────────────────────────────────────────────

start().catch((err) => {
  logger.error({ err: err.message }, 'BRIDGE_STARTUP_FAILED');
  process.exit(1);
});

// Export app for testing
export { app };
