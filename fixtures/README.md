# Local Quickstart counter

This [FX-01](../docs/RESEARCH.md) fixture is for a disposable standalone ledger.
Anyone on that ledger can write the counter. Keep it on local Quickstart.

## Start and initialize

Run from the repository root with Docker running and loopback port 8000 free.
Use Bash, curl, jq, Rust and Cargo 1.100.0, and Stellar CLI 30.0.1.
The first build needs access to crates.io. The [script](scripts/quickstart.sh)
pins a multi-platform Quickstart image by digest and selects protocol 30.

```sh
rustup target add wasm32v1-none
fixtures/scripts/quickstart.sh start
fixtures/scripts/quickstart.sh health
fixtures/scripts/quickstart.sh deploy
fixtures/scripts/quickstart.sh reset
fixtures/scripts/quickstart.sh get
```

- `start` waits for RPC and Friendbot. `health` prints the ledger range, network and versions.
  The RPC endpoint is `http://127.0.0.1:8000/rpc` with passphrase `Standalone Network ; February 2017`.
- `deploy` builds the [contract](contracts/counter/src/lib.rs) with the locked SDK, generates two local
  Stellar CLI identities if needed, funds missing accounts via local Friendbot and checks both balances via RPC.
  Actor A deploys a new contract. Save the printed public addresses and contract ID for this network.
  Each deployment updates the `counter` alias.
- `reset` uses actor B to initialize or restore the counter to 10. It checks both the getter
  and the persistent ledger entry. `get` simulates a read without submitting a transaction.

The CLI config directory is `.secrets/quickstart` in this checkout. It is ignored by Git.
Use the aliases `actor-a`, `actor-b` and `counter` locally. Never share that directory,
seed material, signed envelopes or unfiltered logs.

To recover the public references after deployment, run

```sh
stellar --config-dir "$PWD/.secrets/quickstart" keys address actor-a
stellar --config-dir "$PWD/.secrets/quickstart" keys address actor-b
stellar --config-dir "$PWD/.secrets/quickstart" contract alias show counter \
  --rpc-url http://127.0.0.1:8000/rpc --network-passphrase 'Standalone Network ; February 2017'
```

## Check both actors

```sh
fixtures/scripts/quickstart.sh smoke
fixtures/scripts/quickstart.sh reset
fixtures/scripts/quickstart.sh get
```

Run `smoke` only on a reset fixture. It submits A's increment first, checks 11,
then submits B's write and checks 20. Each check includes the last modified ledger.
The final reset restores 10. These independent CLI calls check the fixture only.

## Proposed TMP-003 interface

| Call | Behavior |
| --- | --- |
| `set(value: u32) -> void` | Write the persistent Symbol key `counter`. Use 10 for setup and 20 for B. |
| `get() -> u32` | Read the same entry. Fails before initialization. |
| `increment() -> u32` | Add one, store and return the result, and emit topic Symbol `increment` with the new u32 as data. |

For the preserved-envelope experiment, reset before each attempt. Prepare A's `increment()`
once in the runner. After freezing A, use B's `set(20)` and confirm the write to this
contract's persistent entry before submitting the saved A. Keep the no-B control separate.
Do not use `smoke`, redeploy or reset during an attempt.

## Stop or start fresh

```sh
docker stop tempa-quickstart
```

Stopping removes the container and ledger. Repeat the start and initialization steps
to create a fresh ledger and fund the local identities again. Use the new deployment ID.
See the [observed results](../docs/EVIDENCE.md#tmp-002--local-quickstart-counter).

## FX-04 resource fixture (`resource`)

The [resource contract](contracts/resource/src/lib.rs) tests entry-size growth against preserved resource declarations on local Quickstart:

```sh
fixtures/scripts/quickstart.sh deploy-resource
fixtures/scripts/quickstart.sh reset-resource
fixtures/scripts/quickstart.sh get-resource
fixtures/scripts/quickstart.sh smoke-resource
fixtures/scripts/quickstart.sh reset-resource
```

| Call | Behavior |
| --- | --- |
| `set_size(size: u32) -> u32` | Write a persistent `Bytes` entry (`payload`) of `size` bytes (max `65536`). Use `32` for setup/reset and `1024` or `4096` for B. |
| `get_size() -> u32` | Read `payload` length. Fails before initialization. |
| `touch_write() -> u32` | Read `payload`, increment its first byte, write the `Bytes` value back, emit `TouchWrite { len, head }`, and return `len`. |
| `get_head() -> u32` | Read byte `0` of `payload` as `u32`. |

See the [TMP-005 experiment record](evidence/TMP-005.md) for observed `writeBytes` and `instructions` exhaustion captures.
