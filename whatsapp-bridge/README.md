# WhatsApp Bridge — README

## Overview

Production WhatsApp Bridge for the TeleCRM Analytics Dashboard.

Uses [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys) — an open-source Node.js WhatsApp Web client — to deliver real WhatsApp messages through a linked WhatsApp account.

> **Important disclaimer**: Baileys is an **unofficial** WhatsApp Web client. It is not affiliated with or endorsed by Meta/WhatsApp. Using unofficial clients may carry account-restriction risk. For regulated or high-volume production use, consider the official [WhatsApp Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api). This bridge is designed with a modular contract so the backend can switch to the Cloud API without changing the CRM frontend.

---

## Architecture

```
CRM Frontend (React)
     ↓  HTTPS via Nginx
FastAPI Backend (Python)
     ↓  HTTP on Docker-internal network (port 3001)
WhatsApp Bridge (Node.js / Baileys)
     ↓  WebSocket (WhatsApp Web protocol)
WhatsApp Servers
     ↓
Recipient's WhatsApp
```

The bridge is **never publicly accessible**. Port 3001 is internal to the Docker network only.

---

## Directory Structure

```
whatsapp-bridge/
  src/
    server.js           — Express HTTP server, startup/shutdown
    whatsapp.js         — Baileys connection management
    routes.js           — HTTP route handlers
    middleware/
      authMiddleware.js — API-key authentication
    utils/
      phone.js          — Phone normalization and JID conversion
      logger.js         — Structured pino logger
  tests/
    phone.test.js       — Unit tests for phone utilities
    routes.test.js      — HTTP route integration tests (mocked Baileys)
  Dockerfile
  package.json
  .dockerignore
  .gitignore
```

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `BRIDGE_API_KEY` | Recommended | _(none)_ | Shared secret for request authentication. Must match `WHATSAPP_BRIDGE_API_KEY` in FastAPI. |
| `PORT` | No | `3001` | HTTP server port |
| `HOST` | No | `0.0.0.0` | Bind address |
| `WHATSAPP_AUTH_DIR` | No | `/app/auth_data` | Path to persistent auth storage (use Docker volume) |
| `LOG_LEVEL` | No | `info` | Pino log level: `trace`, `debug`, `info`, `warn`, `error` |
| `RECONNECT_DELAY_MS` | No | `5000` | Base delay (ms) before reconnection attempt |
| `MAX_RECONNECT_ATTEMPTS` | No | `10` | Maximum reconnection attempts before giving up |
| `NODE_ENV` | No | `production` | Node environment |

---

## API Endpoints

### `GET /health`
No authentication required. Used by Docker HEALTHCHECK and FastAPI.

**Response (always 200):**
```json
{ "success": true, "service": "whatsapp-bridge", "connected": true, "authenticated": true, "state": "connected" }
```

### `GET /status`
Requires API key. Returns detailed operational state.

### `POST /send`
Requires API key.

**Request:**
```json
{ "to": "+919876543210", "message": "Hello from TeleCRM" }
```

**Success (200):**
```json
{ "success": true, "messageId": "3EB0C767D8..." }
```

**Error (400):** Invalid request  
**Error (503):** WhatsApp not connected  
**Error (500):** Baileys send failure  

### `GET /auth/qr`
Requires API key. Returns the current QR code string for authentication.

### `POST /auth/logout`
Requires API key. Logs out the WhatsApp session.

---

## Authentication Procedure (First-Time Setup)

1. Deploy the bridge container (see Deployment section).
2. Check bridge logs: `docker logs -f telecrm_whatsapp_bridge`
3. Wait for the QR code to appear in logs, or retrieve it via API:
   ```bash
   curl -H "Authorization: Bearer YOUR_KEY" http://localhost:3001/auth/qr
   ```
4. On your phone: **WhatsApp → ⋮ → Linked Devices → Link a Device**
5. Scan the QR code.
6. Verify connection: `curl http://localhost:3001/health`
   - `"connected": true` confirms authentication.

**After authentication**, the session is saved to the `whatsapp_auth` Docker volume. The bridge reconnects automatically after container restarts without requiring a new QR scan — unless the account is logged out from the phone.

---

## Session Persistence

The `whatsapp_auth` Docker named volume persists all Baileys authentication credentials. 

> **Critical**: Never run `docker compose down -v` in production. This destroys all volumes including the WhatsApp session and PostgreSQL data.

To back up the session:
```bash
docker run --rm -v whatsapp_auth:/data -v $(pwd):/backup alpine tar czf /backup/wa_auth_backup.tar.gz -C /data .
```

---

## Re-authentication (If Logged Out)

If WhatsApp logs out the linked device:
1. `GET /status` will return `state: "logged_out"`
2. Restart the container: `docker restart telecrm_whatsapp_bridge`
3. A new QR code will be generated. Scan it.
4. Session is re-established.

---

## Running Tests

```bash
npm test
```

Baileys is fully mocked — no real WhatsApp connection or messages are made during tests.

---

## Deployment (EC2 Production)

See the deployment guide artifact for step-by-step EC2 commands.
