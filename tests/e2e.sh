#!/bin/bash
# Production build -> mock API + real server -> hydrate the server's HTML with the Vite-built client.
set -e
cd "$(dirname "$0")/.."
npm run build >/dev/null 2>&1
PIDS=""
trap 'kill $PIDS 2>/dev/null' EXIT
wait_for() { for i in $(seq 1 40); do curl -s -o /dev/null "http://localhost:$1/" && return 0; sleep 0.25; done; echo "server on $1 did not start"; return 1; }

node tests/mock-api.mjs 5190 & PIDS="$PIDS $!"
NODE_ENV=production PORT=5199 API_URL=http://localhost:5190 node server.js >/tmp/ssr-ui-e2e.log 2>&1 & PIDS="$PIDS $!"
NODE_ENV=production PORT=5191 API_URL=http://localhost:1 node server.js >/tmp/ssr-ui-e2e-down.log 2>&1 & PIDS="$PIDS $!"
wait_for 5190; wait_for 5199; wait_for 5191

status=0
for p in / /posts/1 /posts/999 /about; do node tests/e2e-vite.mjs 5199 "$p" 5190 2>/dev/null || status=1; done
code=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:5199/old-about); [ "$code" = 302 ] && echo "PASS redirect 302" || { echo "FAIL redirect ($code)"; status=1; }
code=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:5199/nope); [ "$code" = 404 ] && echo "PASS 404 status" || { echo "FAIL 404 ($code)"; status=1; }
node tests/e2e-template.mjs 5199 || status=1
# API unreachable: the page still renders (200) with its loading state; the browser would retry
down=$(curl -s -w "|%{http_code}" http://localhost:5191/)
case "$down" in *"Loading posts"*"|200") echo "PASS API down: page renders its loading state";; *) echo "FAIL API down"; status=1;; esac
exit $status
