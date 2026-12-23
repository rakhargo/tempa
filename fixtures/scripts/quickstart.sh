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

ensure_actors() {
  local actor a b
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
}

deploy_contract() {
  local alias=$1 dir=$2 wasm=$3
  stellar contract build --locked --manifest-path "$dir/Cargo.toml" --out-dir "$dir/target/fixture"
  ensure_actors
  cli contract deploy --source actor-a --alias "$alias" \
    --wasm "$dir/target/fixture/$wasm"
}

invoke() {
  local contract_alias=$1 actor=$2 send=$3
  shift 3
  cli contract invoke --id "$contract_alias" --source "$actor" --send "$send" -- "$@"
}

check_counter() {
  local value
  value=$(invoke counter actor-a no get)
  [[ "$value" == "$1" ]] || { echo "Expected counter $1, got $value" >&2; exit 1; }
  cli ledger entry fetch contract-data --contract counter --key counter --durability persistent |
    jq -e --argjson expected "$1" '.entries[] |
      select(.val.contract_data.val.u32 == $expected) |
      {counter: .val.contract_data.val, lastModifiedLedgerSeq}'
}

check_resource() {
  local expected_size=$1 value
  value=$(invoke resource actor-a no get_size)
  [[ "$value" == "$expected_size" ]] || { echo "Expected resource size $expected_size, got $value" >&2; exit 1; }
  cli ledger entry fetch contract-data --contract resource --key payload --durability persistent |
    jq -e --argjson expected "$((expected_size * 2))" '.entries[] |
      select((.val.contract_data.val.bytes | length) == $expected) |
      {bytesLength: ((.val.contract_data.val.bytes | length) / 2), lastModifiedLedgerSeq}'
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
  deploy|reset|get|smoke|deploy-resource|reset-resource|get-resource|smoke-resource)
    health >/dev/null || { echo 'Expected healthy local Quickstart on protocol 30.' >&2; exit 1; }
    ;;
  *) echo "Usage: $0 start|health|deploy|reset|get|smoke|deploy-resource|reset-resource|get-resource|smoke-resource" >&2; exit 2 ;;
esac

case "$1" in
  deploy) deploy_contract counter "$contract" counter.wasm ;;
  get) invoke counter actor-a no get ;;
  reset)
    invoke counter actor-b yes set --value 10
    check_counter 10
    ;;
  smoke)
    # Independent CLI calls only. Never use this while A is frozen.
    check_counter 10
    result=$(invoke counter actor-a yes increment)
    [[ "$result" == 11 ]] || { echo "Expected increment to return 11, got $result" >&2; exit 1; }
    check_counter 11
    invoke counter actor-b yes set --value 20
    check_counter 20
    ;;
  deploy-resource) deploy_contract resource fixtures/contracts/resource resource.wasm ;;
  get-resource) invoke resource actor-a no get_size ;;
  reset-resource)
    invoke resource actor-b yes set_size --size 32
    check_resource 32
    ;;
  smoke-resource)
    # Independent CLI calls only. Never use this while A is frozen.
    check_resource 32
    result=$(invoke resource actor-a yes touch_write)
    [[ "$result" == 32 ]] || { echo "Expected touch_write to return 32, got $result" >&2; exit 1; }
    check_resource 32
    invoke resource actor-b yes set_size --size 1024
    check_resource 1024
    ;;
esac
