#!/usr/bin/env bash
# ==============================================================================
# Automated Idempotent Let's Encrypt Certificate Provisioner for TeleCRM
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"
cd "$SCRIPT_DIR"

echo "=================================================================="
echo "  TeleCRM Campaign Intelligence — HTTPS / Let's Encrypt Setup"
echo "=================================================================="

# 1. Load and validate environment variables from .env
if [ ! -f .env ]; then
    echo "[-] ERROR: .env file not found in $SCRIPT_DIR."
    echo "    Please create a .env file from .env.example with your configuration:"
    echo "    cp .env.example .env"
    exit 1
fi

# Export variables from .env
set -a
source .env
set +a

DOMAIN_NAME="${DOMAIN_NAME:-}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-}"

if [ -z "$DOMAIN_NAME" ] || [[ "$DOMAIN_NAME" =~ "<" ]]; then
    echo "[-] ERROR: DOMAIN_NAME is unset or contains placeholder in .env."
    echo "    Please set DOMAIN_NAME in .env (e.g. DOMAIN_NAME=54-89-41-20.sslip.io)"
    exit 1
fi

if [ -z "$CERTBOT_EMAIL" ] || [[ "$CERTBOT_EMAIL" =~ "<" ]]; then
    echo "[-] ERROR: CERTBOT_EMAIL is unset or contains placeholder in .env."
    echo "    Please set CERTBOT_EMAIL in .env (e.g. CERTBOT_EMAIL=your-email@example.com)"
    exit 1
fi

echo "[+] Target Domain: $DOMAIN_NAME"
echo "[+] Certbot Email: $CERTBOT_EMAIL"

# 2. Check DNS Resolution
echo "[+] Checking DNS resolution for $DOMAIN_NAME..."
RESOLVED_IP=$(python3 -c "import socket; print(socket.gethostbyname('$DOMAIN_NAME'))" 2>/dev/null || true)
if [ -z "$RESOLVED_IP" ]; then
    echo "[-] WARNING: DNS lookup failed for $DOMAIN_NAME."
    echo "    Ensure your domain or sslip.io address resolves to this host's public IP."
    read -p "    Continue anyway? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
else
    echo "[+] Domain $DOMAIN_NAME resolves to IP: $RESOLVED_IP"
fi

DATA_PATH="./certbot"
CONF_PATH="$DATA_PATH/conf"
WWW_PATH="$DATA_PATH/www"

mkdir -p "$CONF_PATH"
mkdir -p "$WWW_PATH"

LIVE_CERT_DIR="$CONF_PATH/live/$DOMAIN_NAME"
FULLCHAIN_FILE="$LIVE_CERT_DIR/fullchain.pem"
PRIVKEY_FILE="$LIVE_CERT_DIR/privkey.pem"

# 3. Check for existing genuine Let's Encrypt certificate
EXISTING_CERT=0
if [ -f "$FULLCHAIN_FILE" ] && [ -f "$PRIVKEY_FILE" ]; then
    # Inspect issuer to see if this is already a genuine Let's Encrypt certificate
    ISSUER=$(openssl x509 -in "$FULLCHAIN_FILE" -noout -issuer 2>/dev/null || true)
    if [[ "$ISSUER" =~ "Let's Encrypt" ]]; then
        echo "[+] A valid Let's Encrypt certificate already exists for $DOMAIN_NAME."
        EXISTING_CERT=1
    fi
fi

if [ "$EXISTING_CERT" -eq 1 ]; then
    echo "[+] Keeping existing Let's Encrypt certificates."
    echo "[+] Starting application containers..."
    docker compose up -d --build frontend backend postgres certbot
    echo "[+] Reloading Nginx with certificates..."
    docker compose exec frontend nginx -s reload || true
    echo "[✔] HTTPS setup complete. Services are running securely."
    exit 0
fi

# 4. Generate temporary bootstrap self-signed certificate if none exists
echo "[+] Creating temporary bootstrap certificate for Nginx startup..."
mkdir -p "$LIVE_CERT_DIR"
docker compose run --rm --entrypoint "\
  openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
    -keyout '/etc/letsencrypt/live/$DOMAIN_NAME/privkey.pem' \
    -out '/etc/letsencrypt/live/$DOMAIN_NAME/fullchain.pem' \
    -subj '/CN=$DOMAIN_NAME'" certbot > /dev/null 2>&1

echo "[+] Starting Nginx with bootstrap certificate..."
docker compose up -d --build frontend backend postgres

echo "[+] Waiting for Nginx to initialize on port 80..."
TIMEOUT=30
ELAPSED=0
until curl -s -o /dev/null -w "%{http_code}" "http://localhost/.well-known/acme-challenge/test" > /dev/null 2>&1 || [ $ELAPSED -ge $TIMEOUT ]; do
    sleep 2
    ELAPSED=$((ELAPSED + 2))
done

if [ $ELAPSED -ge $TIMEOUT ]; then
    echo "[-] WARNING: Nginx did not answer locally on port 80 within $TIMEOUT seconds."
    echo "    Continuing to ACME challenge attempt..."
fi

# 5. Clean up bootstrap dummy cert before requesting real certificate
echo "[+] Removing temporary bootstrap certificate files..."
docker compose run --rm --entrypoint "\
  rm -Rf /etc/letsencrypt/live/$DOMAIN_NAME /etc/letsencrypt/archive/$DOMAIN_NAME /etc/letsencrypt/renewal/$DOMAIN_NAME.conf" certbot > /dev/null 2>&1

# 6. Request trusted certificate from Let's Encrypt via Webroot
echo "[+] Requesting Let's Encrypt certificate for $DOMAIN_NAME..."

CERTBOT_EXIT=0
docker compose run --rm --entrypoint "\
  certbot certonly --webroot -w /var/www/certbot \
    --email $CERTBOT_EMAIL \
    -d $DOMAIN_NAME \
    --rsa-key-size 4096 \
    --agree-tos \
    --force-renewal \
    --non-interactive" certbot || CERTBOT_EXIT=$?

if [ $CERTBOT_EXIT -ne 0 ]; then
    echo "[-] =================================================================="
    echo "[-] ERROR: Certbot failed to obtain a certificate for $DOMAIN_NAME."
    echo "[-] Diagnostic Troubleshooting Steps:"
    echo "    1. AWS Security Group: Verify inbound TCP port 80 AND port 443 are open to 0.0.0.0/0."
    echo "    2. DNS: Verify $DOMAIN_NAME resolves to this server's public IP ($RESOLVED_IP)."
    echo "    3. Rate Limits: If you ran this multiple times, Let's Encrypt may have rate-limited requests."
    echo "[-] =================================================================="

    echo "[+] Restoring temporary certificate so Nginx remains operational..."
    docker compose run --rm --entrypoint "\
      openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
        -keyout '/etc/letsencrypt/live/$DOMAIN_NAME/privkey.pem' \
        -out '/etc/letsencrypt/live/$DOMAIN_NAME/fullchain.pem' \
        -subj '/CN=$DOMAIN_NAME'" certbot > /dev/null 2>&1
    docker compose exec frontend nginx -s reload || true
    exit 1
fi

# 7. Reload Nginx to load the genuine Let's Encrypt certificate
echo "[+] Reloading Nginx with genuine Let's Encrypt certificates..."
docker compose exec frontend nginx -s reload

# 8. Start background certbot renewal daemon
echo "[+] Starting certbot auto-renewal daemon..."
docker compose up -d certbot

echo "=================================================================="
echo "[✔] SUCCESS! TeleCRM is now served securely over HTTPS."
echo "    Access the application at: https://$DOMAIN_NAME"
echo "=================================================================="
