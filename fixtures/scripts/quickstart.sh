#!/usr/bin/env bash
set -euo pipefail

image=stellar/quickstart@sha256:f71acf58972277966ca954ae24c8cec4c028b1dd7e0ee2d588d50e099e6ae14c
url=http://127.0.0.1:8000
passphrase='Standalone Network ; February 2017'

rpc() {
  curl -q --noproxy '*' -fsS --max-time 5 -H 'Content-Type: application/json' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\"}" "$url/rpc" |
    jq -e '.result'
}

health() {
  rpc getHealth | jq -e 'select(.status == "healthy")' || return 1
  rpc getNetwork | jq -e --arg local "$passphrase" \
    'select(.passphrase == $local and (.protocolVersion | tostring) == "30")' || return 1
  rpc getVersionInfo
}

case ${1:-} in
  start)
    docker run -d --rm --name tempa-quickstart -p 127.0.0.1:8000:8000 \
      "$image" --local --protocol-version 30
    for ((i=0; i<90; i++)); do
      if health >/dev/null 2>&1; then
        health
        exit 0
      fi
      sleep 1
    done
    echo 'Quickstart did not become ready. Check docker logs tempa-quickstart.' >&2
    exit 1
    ;;
  health) health ;;
  *) echo "Usage: $0 start|health" >&2; exit 2 ;;
esac
