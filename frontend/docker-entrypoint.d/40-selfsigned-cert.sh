#!/bin/sh
set -eu
CERT_DIR="${CERT_DIR:-/etc/nginx/certs}"
SELF_SIGNED_SUBJECT="/CN=stake-dashboard"
# Extra names the certificate must cover when served beyond localhost, e.g.
# TLS_SAN="IP:192.168.1.10,DNS:dashboard.home.example"
SAN="DNS:localhost,IP:127.0.0.1${TLS_SAN:+,$TLS_SAN}"

generate=0
if [ ! -f "$CERT_DIR/server.crt" ] || [ ! -f "$CERT_DIR/server.key" ]; then
    echo "Generating self-signed TLS certificate (first run)..."
    generate=1
elif ! openssl x509 -in "$CERT_DIR/server.crt" -noout -checkend 2592000 >/dev/null; then
    # Only ever replace a certificate this script issued; a user-supplied one is
    # theirs to renew.
    if openssl x509 -in "$CERT_DIR/server.crt" -noout -subject -nameopt compat \
        | grep -q "$SELF_SIGNED_SUBJECT\$"; then
        echo "Self-signed TLS certificate expires within 30 days; regenerating..."
        generate=1
    else
        echo "WARNING: the supplied TLS certificate expires within 30 days." >&2
    fi
fi

if [ "$generate" -eq 1 ]; then
    mkdir -p "$CERT_DIR"
    openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
        -keyout "$CERT_DIR/server.key" -out "$CERT_DIR/server.crt" \
        -subj "$SELF_SIGNED_SUBJECT" \
        -addext "subjectAltName=$SAN"
    chmod 600 "$CERT_DIR/server.key"
fi
