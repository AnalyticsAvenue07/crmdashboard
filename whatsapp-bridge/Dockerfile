# ─────────────────────────────────────────────────────────────────────────────
# WhatsApp Bridge — Production Dockerfile
#
# Node.js 20 LTS (Active LTS)
# Compatible with @whiskeysockets/baileys 7.3.0
# ─────────────────────────────────────────────────────────────────────────────

FROM node:20-alpine AS base

# Install system dependencies required by Baileys (for libsignal-node and ws)
RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    libc6-compat

WORKDIR /app

# ── Dependency installation ────────────────────────────────────────────────────

FROM base AS deps

COPY package.json package-lock.json* ./
RUN npm ci --only=production --no-audit --no-fund

# ── Production image ───────────────────────────────────────────────────────────

FROM node:20-alpine AS runner

# Non-root user for security
RUN addgroup -g 1001 -S bridgegroup && \
    adduser  -u 1001 -S bridgeuser -G bridgegroup

WORKDIR /app

# Copy production dependencies
COPY --from=deps /app/node_modules ./node_modules

# Copy application source
COPY src/ ./src/
COPY package.json ./

# Auth data directory — must be a named Docker volume for persistence
RUN mkdir -p /app/auth_data && \
    chown -R bridgeuser:bridgegroup /app

USER bridgeuser

# Internal port — never publish to host directly
EXPOSE 3001

# Health check using the /health endpoint
# Starts after 30s to allow WhatsApp connection initialization
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD wget -qO- http://localhost:3001/health || exit 1

ENV NODE_ENV=production \
    PORT=3001 \
    HOST=0.0.0.0 \
    WHATSAPP_AUTH_DIR=/app/auth_data \
    LOG_LEVEL=info

CMD ["node", "src/server.js"]
