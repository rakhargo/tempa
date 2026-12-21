#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."

image=stellar/quickstart@sha256:f71acf58972277966ca954ae24c8cec4c028b1dd7e0ee2d588d50e099e6ae14c
url=http://127.0.0.1:8000
passphrase='Standalone Network ; February 2017'
config="$PWD/.secrets/quickstart"
contract=fixtures/contracts/counter

rpc() {
  curl -q --noproxy '*' -fsS --max-time 3 -H 'Content-Type: application/json' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\"}" "$url/rpc" |
    jq -e '.result'
}

health() {
  rpc getHealth | jq -e 'select(.status == "healthy")' || return 1
  rpc getNetwork | jq -e --arg local "$passphrase" \
    'select(.passphrase == $local and (.protocolVersion | tostring) == "30")' || return 1
  rpc getVersionInfo
}

# Keep the developer's default aliases, signing options and network out of this run.
cli() {
  env -i PATH="$PATH" HOME="$config" STELLAR_RPC_URL="$url/rpc" \
    STELLAR_NETWORK_PASSPHRASE="$passphrase" \
    stellar --no-cache --config-dir "$config" "$@"
}

fund() {
  local address=$1 account i
  account=$(cli ledger entry fetch account --account "$address")
  if jq -e '.entries == []' <<<"$account" >/dev/null; then
    curl -q --noproxy '*' -fsS --max-time 20 \
      "$url/friendbot?addr=$address" -o /dev/null
    # Wait for RPC ingestion without submitting a second funding request.
    for ((i=0; i<10; i++)); do
      account=$(cli ledger entry fetch account --account "$address")
      if jq -e '.entries | length > 0' <<<"$account" >/dev/null; then break; fi
      sleep 1
    done
  fi
  jq -e --arg id "$address" '
    .entries[].val.account | select(.account_id == $id and (.balance | test("^[1-9][0-9]*$"))) |
    {account: $id, stroops: .balance}' <<<"$account" || {
      echo "Could not confirm funding for $address" >&2
      exit 1
    }
}

deploy() {
  local actor a b
  stellar contract build --locked --manifest-path "$contract/Cargo.toml" --out-dir "$contract/target/fixture"
  mkdir -p "$config"
  for actor in actor-a actor-b; do
    if [[ ! -f "$config/identity/$actor.toml" ]]; then
      cli keys generate "$actor" --as-secret
    fi
  done
  a=$(cli keys address actor-a)
  b=$(cli keys address actor-b)
  [[ "$a" != "$b" ]] || { echo 'Actors must be distinct.' >&2; exit 1; }
  echo actor-a
  fund "$a"
  echo actor-b
  fund "$b"
  cli contract deploy --source actor-a --alias counter \
    --wasm "$contract/target/fixture/counter.wasm"
}

invoke() {
  local actor=$1 send=$2
  shift 2
  cli contract invoke --id counter --source "$actor" --send "$send" -- "$@"
}

check_counter() {
  local value
  value=$(invoke actor-a no get)
  [[ "$value" == "$1" ]] || { echo "Expected counter $1, got $value" >&2; exit 1; }
  cli ledger entry fetch contract-data --contract counter --key counter --durability persistent |
    jq -e --argjson expected "$1" '.entries[] |
      select(.val.contract_data.val.u32 == $expected) |
      {counter: .val.contract_data.val, lastModifiedLedgerSeq}'
}

case ${1:-} in
  start)
    docker run -d --rm --name tempa-quickstart -p 127.0.0.1:8000:8000 \
      "$image" --local --protocol-version 30
    for ((i=0; i<90; i++)); do
      # Friendbot starts a few ledgers after RPC.
      if health >/dev/null 2>&1 && docker exec tempa-quickstart supervisorctl status friendbot | grep -q RUNNING; then
        health
        exit 0
      fi
      sleep 1
    done
    echo 'Quickstart did not become ready. Check docker logs tempa-quickstart.' >&2
    exit 1
    ;;
  health) health; exit ;;
  deploy|reset|get|smoke)
    health >/dev/null || { echo 'Expected healthy local Quickstart on protocol 30.' >&2; exit 1; }
    ;;
  *) echo "Usage: $0 start|health|deploy|reset|get|smoke" >&2; exit 2 ;;
esac

case "$1" in
  deploy) deploy ;;
  get) invoke actor-a no get ;;
  reset)
    invoke actor-b yes set --value 10
    check_counter 10
    ;;
  smoke)
    # Independent CLI calls only. Never use this while A is frozen.
    check_counter 10
    result=$(invoke actor-a yes increment)
    [[ "$result" == 11 ]] || { echo "Expected increment to return 11, got $result" >&2; exit 1; }
    check_counter 11
    invoke actor-b yes set --value 20
    check_counter 20
    ;;
esac
