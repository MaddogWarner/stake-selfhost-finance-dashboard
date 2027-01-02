#!/usr/bin/env bash
# Usage:
#   ./scripts/rotate-token.sh          (prompts silently for token)
#   printf '%s\n' "$TOKEN" | ./scripts/rotate-token.sh
#
# Updates STAKE_SESSION_TOKEN in .env and comments out STAKE_USERNAME,
# STAKE_PASSWORD, and STAKE_OTP. Prefer the dashboard "Connect Stake" flow,
# which stores the token encrypted in PostgreSQL.
set -euo pipefail

if [[ $# -gt 0 ]]; then
  echo "Error: do not pass the token as a command-line argument (it exposes it in shell history and ps)." >&2
  echo "Run without arguments to enter it silently, or pipe it via stdin." >&2
  exit 1
fi

ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "Error: .env not found at $ENV_FILE" >&2
  exit 1
fi

if [[ -t 0 ]]; then
  IFS= read -r -s -p "Enter new STAKE_SESSION_TOKEN: " TOKEN
  echo
else
  IFS= read -r TOKEN || true
fi

if [[ -z "$TOKEN" ]]; then
  echo "Error: token must not be empty." >&2
  exit 1
fi

umask 077
STAKE_NEW_TOKEN="$TOKEN" ENV_FILE_PATH="$ENV_FILE" python3 - <<'PY'
import os
import tempfile
from pathlib import Path

token = os.environ["STAKE_NEW_TOKEN"]
if "\n" in token or "\r" in token:
    raise SystemExit("Error: token must be a single line.")

env_path = Path(os.environ["ENV_FILE_PATH"])
lines = env_path.read_text(encoding="utf-8").splitlines(keepends=True)
out: list[str] = []
replaced = False
for line in lines:
    if line.startswith("STAKE_SESSION_TOKEN="):
        out.append(f"STAKE_SESSION_TOKEN={token}\n")
        replaced = True
    elif line.startswith(("STAKE_USERNAME=", "STAKE_PASSWORD=", "STAKE_OTP=")):
        out.append(f"# {line}")
    else:
        out.append(line)

if not replaced:
    if out and not out[-1].endswith("\n"):
        out[-1] += "\n"
    out.append(f"STAKE_SESSION_TOKEN={token}\n")

fd, tmp_name = tempfile.mkstemp(dir=env_path.parent, prefix=".env.tmp.")
try:
    os.fchmod(fd, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.writelines(out)
    os.replace(tmp_name, env_path)
except Exception:
    os.unlink(tmp_name)
    raise
PY

echo "Done. STAKE_SESSION_TOKEN updated in .env (mode 0600); bootstrap credentials commented out."
