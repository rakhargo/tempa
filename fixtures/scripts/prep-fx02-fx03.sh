#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."

url=http://127.0.0.1:8000
passphrase='Standalone Network ; February 2017'
config="$PWD/.secrets/quickstart"

cli() {
  env -i PATH="$PATH" HOME="$config" STELLAR_RPC_URL="$url/rpc" \
    STELLAR_NETWORK_PASSPHRASE="$passphrase" \
    stellar --no-cache --config-dir "$config" "$@"
}

fixtures/scripts/quickstart.sh health >/dev/null || {
  echo 'Expected healthy local Quickstart on protocol 30.' >&2
  exit 1
}

check_u32_entry() {
  local alias=$1 key=$2 expected=$3 method=$4 actual
  actual=$(cli contract invoke --id "$alias" --source actor-a --send no -- "$method")
  [[ "$actual" == "$expected" ]] || { echo "Expected $alias.$method() == $expected, got $actual" >&2; exit 1; }
  cli ledger entry fetch contract-data --contract "$alias" --key "$key" --durability persistent |
    jq -e --argjson expected "$expected" '.entries[] |
      select(.val.contract_data.val.u32 == $expected) |
      {key: $expected, lastModifiedLedgerSeq}'
}

case ${1:-} in
  deploy)
    for name in price gate; do
      stellar contract build --locked --manifest-path "fixtures/contracts/$name/Cargo.toml" \
        --out-dir "fixtures/contracts/$name/target/fixture"
      cli contract deploy --source actor-a --alias "$name" \
        --wasm "fixtures/contracts/$name/target/fixture/$name.wasm"
    done
    ;;
  reset)
    cli contract invoke --id price --source actor-b --send yes -- set_price --value 100
    check_u32_entry price price 100 get_price
    cli contract invoke --id gate --source actor-b --send yes -- set_enabled --flag 1
    check_u32_entry gate enabled 1 is_enabled
    ;;
  smoke)
    check_u32_entry price price 100 get_price
    [[ "$(cli contract invoke --id price --source actor-a --send yes -- quote)" == 100 ]]
    cli contract invoke --id price --source actor-b --send yes -- set_price --value 80
    check_u32_entry price price 80 get_price

    check_u32_entry gate enabled 1 is_enabled
    [[ "$(cli contract invoke --id gate --source actor-a --send yes -- execute)" == 1 ]]
    cli contract invoke --id gate --source actor-b --send yes -- set_enabled --flag 0
    check_u32_entry gate enabled 0 is_enabled
    ;;
  *)
    echo "Usage: $0 deploy|reset|smoke" >&2
    exit 2
    ;;
esac
