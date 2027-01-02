#!/bin/sh
set -eu
CERT_DIR="${CERT_DIR:-/etc/nginx/certs}"
SERVER_NAME_INC="${SERVER_NAME_INC:-/etc/nginx/server_name.inc}"
SELF_SIGNED_SUBJECT="/CN=stake-dashboard"
# Extra names the certificate must cover when served beyond localhost, e.g.
# TLS_SAN="IP:192.168.1.10,DNS:dashboard.home.example"
SAN="DNS:localhost,IP:127.0.0.1${TLS_SAN:+,$TLS_SAN}"

# Build the port-80 redirect allowlist from localhost, 127.0.0.1, TLS_SAN, and
# optional ALLOWED_HOSTS so arbitrary Host headers are rejected (444).
hosts="localhost 127.0.0.1"
OLD_IFS="$IFS"
IFS=","
for entry in ${TLS_SAN:-}; do
    value=""
    case "$entry" in
        DNS:*) value="${entry#DNS:}" ;;
        IP:*) value="${entry#IP:}" ;;
    esac
    case "$value" in
        ""|*[!A-Za-z0-9.:-]*) ;;
        *) hosts="$hosts $value" ;;
    esac
done
IFS="$OLD_IFS"
for entry in ${ALLOWED_HOSTS:-}; do
    case "$entry" in
        ""|*[!A-Za-z0-9.:-]*) ;;
        *) hosts="$hosts $entry" ;;
    esac
done
printf 'server_name %s;\n' "$hosts" > "$SERVER_NAME_INC"

generate=0
if [ ! -f "$CERT_DIR/server.crt" ] || [ ! -f "$CERT_DIR/server.key" ]; then
    echo "Generating self-signed TLS certificate (first run)..."
    generate=1
elif ! openssl x509 -in "$CERT_DIR/server.crt" -noout -checkend 2592000 >/dev/null; then
    # Only ever replace a certificate this script issued; a user-supplied one is
    # theirs to renew. Match the entire subject line exactly.
    if openssl x509 -in "$CERT_DIR/server.crt" -noout -subject -nameopt compat \
        | grep -Eq "^subject= ?${SELF_SIGNED_SUBJECT}$"; then
        echo "Self-signed TLS certificate expires within 30 days; regenerating..."
        generate=1
    else
        echo "WARNING: the supplied TLS certificate expires within 30 days." >&2
    fi
fi

if [ "$generate" -eq 1 ]; then
    mkdir -p "$CERT_DIR"
    # Create the private key with mode 0600 atomically (no world-readable window).
    (
        umask 077
        openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
            -keyout "$CERT_DIR/server.key" -out "$CERT_DIR/server.crt" \
            -subj "$SELF_SIGNED_SUBJECT" \
            -addext "subjectAltName=$SAN"
    )
    chmod 644 "$CERT_DIR/server.crt"
fi
