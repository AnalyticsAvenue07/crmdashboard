#!/bin/sh
set -e

# Resolve DOMAIN_NAME with fallback
if [ -z "$DOMAIN_NAME" ]; then
    echo "[ENTRYPOINT] WARNING: DOMAIN_NAME environment variable is unset. Defaulting to localhost."
    DOMAIN_NAME="localhost"
fi

echo "[ENTRYPOINT] Initializing Nginx for domain: ${DOMAIN_NAME}"

CERT_DIR="/etc/letsencrypt/live/${DOMAIN_NAME}"
FULLCHAIN="${CERT_DIR}/fullchain.pem"
PRIVKEY="${CERT_DIR}/privkey.pem"

# Ensure SSL certificate directory and files exist to prevent Nginx startup failure
if [ ! -f "$FULLCHAIN" ] || [ ! -f "$PRIVKEY" ]; then
    echo "[ENTRYPOINT] No SSL certificate found at ${CERT_DIR}."
    echo "[ENTRYPOINT] Generating temporary self-signed certificate for bootstrap..."
    mkdir -p "$CERT_DIR"
    openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
        -keyout "$PRIVKEY" \
        -out "$FULLCHAIN" \
        -subj "/CN=${DOMAIN_NAME}" 2>/dev/null
    echo "[ENTRYPOINT] Temporary certificate generated successfully."
fi

# Substitute DOMAIN_NAME into Nginx template (retaining all Nginx internal variables like $host)
echo "[ENTRYPOINT] Rendering /etc/nginx/conf.d/default.conf from template..."
envsubst '${DOMAIN_NAME}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf

# Verify Nginx configuration syntax
nginx -t

echo "[ENTRYPOINT] Starting Nginx..."
exec "$@"
