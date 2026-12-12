#!/bin/sh
# Serves the repo under /share-preview-inspector/ (like GitHub Pages) and runs
# tests/browser.html in headless Chrome. Exit status is non-zero on failure.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
PORT=${PORT:-8765}
TMP=$(mktemp -d)
ln -s "$ROOT" "$TMP/share-preview-inspector"
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$TMP" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$TMP"' EXIT
sleep 1
OUT=$("$CHROME" --headless=new --disable-gpu --no-first-run --user-data-dir="$TMP/profile" \
  --virtual-time-budget=15000 --dump-dom \
  "http://127.0.0.1:$PORT/share-preview-inspector/tests/browser.html" 2>/dev/null)
REPORT=$(printf '%s' "$OUT" | sed -n '/<pre id="out">/,/<\/pre>/p' | sed -e 's/<[^>]*>//g' -e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&quot;/"/g' -e 's/&amp;/\&/g')
printf '%s\n' "$REPORT"
printf '%s' "$REPORT" | grep -q '^[[:space:]]*ALL PASSED'
