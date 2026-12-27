#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."

image=stellar/quickstart@sha256:f71acf58972277966ca954ae24c8cec4c028b1dd7e0ee2d588d50e099e6ae14c
url=http://127.0.0.1:8000
passphrase='Standalone Network ; February 2017'
config="$PWD/.secrets/quickstart"
fixtures=(counter price gate resource)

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
  local alias=$1 dir="fixtures/contracts/$1" wasm="$1.wasm"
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

check_u32_entry() {
  local alias=$1 key=$2 method=$3 expected=$4 value
  value=$(invoke "$alias" actor-a no "$method")
  [[ "$value" == "$expected" ]] || {
    echo "Expected $alias.$method() == $expected, got $value" >&2
    exit 1
  }
  cli ledger entry fetch contract-data --contract "$alias" --key "$key" --durability persistent |
    jq -e --arg alias "$alias" --arg key "$key" --argjson expected "$expected" '
      .entries[] |
      select(.val.contract_data.val.u32 == $expected) |
      {contract: $alias, key: $key, u32: .val.contract_data.val.u32, lastModifiedLedgerSeq}'
}

check_resource() {
  local expected_size=$1 expected_head=${2:-} value head head_hex
  value=$(invoke resource actor-a no get_size)
  [[ "$value" == "$expected_size" ]] || {
    echo "Expected resource size $expected_size, got $value" >&2
    exit 1
  }
  if [[ -n "$expected_head" ]]; then
    head=$(invoke resource actor-a no get_head)
    [[ "$head" == "$expected_head" ]] || {
      echo "Expected resource head $expected_head, got $head" >&2
      exit 1
    }
    head_hex=$(printf '%02x' "$expected_head")
  else
    head_hex=""
  fi
  cli ledger entry fetch contract-data --contract resource --key payload --durability persistent |
    jq -e --argjson expected "$((expected_size * 2))" --arg head_hex "$head_hex" '
      .entries[] |
      select((.val.contract_data.val.bytes | length) == $expected) |
      select($head_hex == "" or ((.val.contract_data.val.bytes[0:2]) == $head_hex)) |
      {contract: "resource", bytesLength: ((.val.contract_data.val.bytes | length) / 2), headHex: .val.contract_data.val.bytes[0:2], lastModifiedLedgerSeq}'
}

for_target() {
  local fn=$1 target=${2:-all} item
  case "$target" in
    all)
      for item in "${fixtures[@]}"; do
        "$fn" "$item"
      done
      ;;
    counter|price|gate|resource)
      "$fn" "$target"
      ;;
    *)
      echo "Unknown fixture '$target'. Expected one of: counter, price, gate, resource, all." >&2
      exit 2
      ;;
  esac
}

get_one() {
  case "$1" in
    counter) invoke counter actor-a no get ;;
    price) invoke price actor-a no get_price ;;
    gate) invoke gate actor-a no is_enabled ;;
    resource) invoke resource actor-a no get_size ;;
  esac
}

check_one() {
  case "$1" in
    counter) check_u32_entry counter counter get 10 ;;
    price) check_u32_entry price price get_price 100 ;;
    gate) check_u32_entry gate enabled is_enabled 1 ;;
    resource) check_resource 32 97 ;;
  esac
}

reset_one() {
  case "$1" in
    counter)
      invoke counter actor-b yes set --value 10
      check_one counter
      ;;
    price)
      invoke price actor-b yes set_price --value 100
      check_one price
      ;;
    gate)
      invoke gate actor-b yes set_enabled --flag 1
      check_one gate
      ;;
    resource)
      invoke resource actor-b yes set_size --size 32
      check_one resource
      ;;
  esac
}

setup_one() {
  deploy_contract "$1"
  reset_one "$1"
}

smoke_one() {
  local result trap_output
  # Independent CLI calls only. Never use smoke/reset while A is frozen.
  case "$1" in
    counter)
      check_one counter
      result=$(invoke counter actor-a yes increment)
      [[ "$result" == 11 ]] || { echo "Expected increment to return 11, got $result" >&2; exit 1; }
      check_u32_entry counter counter get 11
      invoke counter actor-b yes set --value 20
      check_u32_entry counter counter get 20
      ;;
    price)
      check_one price
      result=$(invoke price actor-a yes quote)
      [[ "$result" == 100 ]] || { echo "Expected quote to return 100, got $result" >&2; exit 1; }
      check_u32_entry price price get_price 100
      invoke price actor-b yes set_price --value 80
      check_u32_entry price price get_price 80
      result=$(invoke price actor-a yes quote)
      [[ "$result" == 80 ]] || { echo "Expected quote after B to return 80, got $result" >&2; exit 1; }
      ;;
    gate)
      check_one gate
      result=$(invoke gate actor-a yes execute)
      [[ "$result" == 1 ]] || { echo "Expected execute to return 1, got $result" >&2; exit 1; }
      invoke gate actor-b yes set_enabled --flag 0
      check_u32_entry gate enabled is_enabled 0
      if trap_output=$(invoke gate actor-a no execute 2>&1); then
        echo "Expected disabled gate.execute() to trap, got: $trap_output" >&2
        exit 1
      fi
      grep -qE 'HostError: Error\(WasmVm, InvalidAction\)|feature disabled' <<<"$trap_output" || {
        echo "Expected disabled gate.execute() trap, got: $trap_output" >&2
        exit 1
      }
      echo "gate disabled trap verified (HostError: WasmVm InvalidAction)"
      ;;
    resource)
      check_one resource
      result=$(invoke resource actor-a yes touch_write)
      [[ "$result" == 32 ]] || { echo "Expected touch_write to return 32, got $result" >&2; exit 1; }
      check_resource 32 98
      invoke resource actor-b yes set_size --size 1024
      check_resource 1024 97
      ;;
  esac
}

verify_target() {
  local target=${1:-all}
  for_target setup_one "$target"
  for_target check_one "$target"
  for_target smoke_one "$target"
  for_target reset_one "$target"
  for_target check_one "$target"
  # Second dirty->reset pass confirms repeatability across mutated/trapped states.
  for_target smoke_one "$target"
  for_target reset_one "$target"
  for_target check_one "$target"
}

bindings_json() {
  local a b c_counter c_price c_gate c_resource version_info
  a=$(cli keys address actor-a)
  b=$(cli keys address actor-b)
  version_info=$(rpc getVersionInfo)
  c_counter=$(cli contract alias show counter --rpc-url "$url/rpc" --network-passphrase "$passphrase" 2>/dev/null || echo "")
  c_price=$(cli contract alias show price --rpc-url "$url/rpc" --network-passphrase "$passphrase" 2>/dev/null || echo "")
  c_gate=$(cli contract alias show gate --rpc-url "$url/rpc" --network-passphrase "$passphrase" 2>/dev/null || echo "")
  c_resource=$(cli contract alias show resource --rpc-url "$url/rpc" --network-passphrase "$passphrase" 2>/dev/null || echo "")
  jq -n \
    --arg url "$url/rpc" \
    --argjson version "$version_info" \
    --arg a "$a" \
    --arg b "$b" \
    --arg counter "$c_counter" \
    --arg price "$c_price" \
    --arg gate "$c_gate" \
    --arg resource "$c_resource" '
    {
      network: "local",
      rpcUrl: $url,
      protocolVersion: $version.protocolVersion,
      rpcVersion: $version.version,
      coreVersion: $version.captiveCoreVersion,
      actors: { actorA: $a, actorB: $b },
      contracts: (
        {}
        + (if $counter != "" then { counter: $counter } else {} end)
        + (if $price != "" then { price: $price } else {} end)
        + (if $gate != "" then { gate: $gate } else {} end)
        + (if $resource != "" then { resource: $resource } else {} end)
      )
    }'
}

usage() {
  cat >&2 <<USAGE
Usage: $0 <command> [target]

Lifecycle:
  start | stop | health | bindings

Unified harness commands (target: counter|price|gate|resource|all):
  setup [all] | deploy [counter] | reset [counter] | get [counter] | check [all] | smoke [counter] | verify [all]

Shortcut aliases:
  setup-<fixture> | deploy-<fixture> | reset-<fixture> | get-<fixture> | check-<fixture> | smoke-<fixture>
  setup-all | deploy-all | reset-all | check-all | smoke-all | verify-all
USAGE
  exit 2
}

cmd=${1:-}
target=${2:-}
[[ -n "$cmd" && $# -le 2 ]] || usage
if [[ -n "$target" ]]; then
  case "$cmd" in
    deploy|setup|reset|get|check|smoke|verify) ;;
    *) usage ;;
  esac
  case "$target" in
    counter|price|gate|resource|all) ;;
    *)
      echo "Unknown fixture '$target'. Expected one of: counter, price, gate, resource, all." >&2
      exit 2
      ;;
  esac
  [[ "$cmd" != get || "$target" != all ]] || usage
else
  case "$cmd" in
    deploy|reset|get|smoke) target=counter ;;
    setup|check|verify) target=all ;;
  esac
fi

require_health() {
  health >/dev/null || { echo 'Expected healthy local Quickstart on protocol 30.' >&2; exit 1; }
}

case "$cmd" in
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
  stop)
    docker stop tempa-quickstart >/dev/null 2>&1 || true
    ;;
  health) health ;;
  bindings) require_health; bindings_json ;;
  deploy) require_health; for_target deploy_contract "$target" ;;
  setup) require_health; for_target setup_one "$target" ;;
  reset) require_health; for_target reset_one "$target" ;;
  get) [[ "$target" != all ]] || usage; require_health; get_one "$target" ;;
  check) require_health; for_target check_one "$target" ;;
  smoke) require_health; for_target smoke_one "$target" ;;
  verify) require_health; verify_target "$target" ;;
  deploy-all) require_health; for_target deploy_contract all ;;
  setup-all) require_health; for_target setup_one all ;;
  reset-all) require_health; for_target reset_one all ;;
  check-all) require_health; for_target check_one all ;;
  smoke-all) require_health; for_target smoke_one all ;;
  verify-all) require_health; verify_target all ;;
  deploy-counter|deploy-price|deploy-gate|deploy-resource) require_health; deploy_contract "${cmd#deploy-}" ;;
  setup-counter|setup-price|setup-gate|setup-resource) require_health; setup_one "${cmd#setup-}" ;;
  reset-counter|reset-price|reset-gate|reset-resource) require_health; reset_one "${cmd#reset-}" ;;
  get-counter|get-price|get-gate|get-resource) require_health; get_one "${cmd#get-}" ;;
  check-counter|check-price|check-gate|check-resource) require_health; check_one "${cmd#check-}" ;;
  smoke-counter|smoke-price|smoke-gate|smoke-resource) require_health; smoke_one "${cmd#smoke-}" ;;
  *) usage ;;
esac
