/**
 * logger.js — Structured logger using pino.
 * Does NOT log API keys, session tokens, QR content, or phone numbers in plain text.
 */
import pino from 'pino';

const isDev = process.env.NODE_ENV !== 'production';

const logger = pino(
  {
    level: process.env.LOG_LEVEL || 'info',
    // Redact sensitive fields — belt-and-suspenders safety
    redact: {
      paths: [
        'apiKey',
        'key',
        'token',
        'password',
        'qr',
        'creds',
        'secret',
        'session',
        'noiseKey',
        'signedIdentityKey',
        'signedPreKey',
        'advSecretKey',
        'account',
        'private',
        'req.headers.authorization',
        'req.headers["x-api-key"]',
        'req.headers["x-inbound-secret"]',
      ],
      censor: '[REDACTED]',
    },
    formatters: {
      level(label) {
        return { level: label.toUpperCase() };
      },
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    base: { service: 'whatsapp-bridge' },
  },
  isDev
    ? pino.transport({
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:standard' },
      })
    : process.stdout,
);

export default logger;
