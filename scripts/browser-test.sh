#!/bin/sh
# Serves the repo under /share-preview-inspector/ (like GitHub Pages) and runs
# tests/browser.html in headless Chrome. Exit status is non-zero on failure.
#   CHROME=/path/to/chrome   use a specific browser binary
#   CHROME_FLAGS=--no-sandbox extra flags (needed in some Linux containers)
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
PORT=${PORT:-8765}

if [ -z "${CHROME:-}" ]; then
  for c in \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" \
    google-chrome google-chrome-stable chromium chromium-browser; do
    if [ -x "$c" ] || command -v "$c" >/dev/null 2>&1; then CHROME=$c; break; fi
  done
fi
if [ -z "${CHROME:-}" ]; then
  echo "No Chrome or Chromium found; set CHROME=/path/to/chrome" >&2
  exit 2
fi

TMP=$(mktemp -d)
ln -s "$ROOT" "$TMP/share-preview-inspector"
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$TMP" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$TMP"' EXIT
sleep 1
# shellcheck disable=SC2086
OUT=$("$CHROME" --headless=new --disable-gpu --no-first-run ${CHROME_FLAGS:-} \
  --user-data-dir="$TMP/profile" --virtual-time-budget=15000 --dump-dom \
  "http://127.0.0.1:$PORT/share-preview-inspector/tests/browser.html" 2>/dev/null)
REPORT=$(printf '%s' "$OUT" | sed -n '/<pre id="out">/,/<\/pre>/p' | sed -e 's/<[^>]*>//g' -e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&quot;/"/g' -e 's/&amp;/\&/g')
printf '%s\n' "$REPORT"
printf '%s' "$REPORT" | grep -q '^[[:space:]]*ALL PASSED'
