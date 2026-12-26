# Local Quickstart fixtures

These [FX-01–FX-04](../docs/RESEARCH.md) fixtures are for a disposable standalone ledger on protocol 30.
Anyone on that ledger can update or reset fixture state. Keep them on local Quickstart.

## Start and unified harness

Run from the repository root with Docker running and loopback port 8000 free.
Use Bash, curl, jq, Rust and Cargo 1.100.0, and Stellar CLI 30.0.1.
The first build needs access to crates.io. The [script](scripts/quickstart.sh)
pins a multi-platform Quickstart image by digest and selects protocol 30.

```sh
rustup target add wasm32v1-none
fixtures/scripts/quickstart.sh start
fixtures/scripts/quickstart.sh health
fixtures/scripts/quickstart.sh setup-all
fixtures/scripts/quickstart.sh verify-all
fixtures/scripts/quickstart.sh bindings
```

- `start` waits for RPC and Friendbot. `stop` stops the container and removes its ephemeral ledger.
  `health` prints the ledger range, network and versions.
  The RPC endpoint is `http://127.0.0.1:8000/rpc` with passphrase `Standalone Network ; February 2017`.
- `setup-all` (or `setup <counter|price|gate|resource|all>`) builds each locked contract Wasm,
  generates and funds distinct `actor-a` and `actor-b` identities via local Friendbot, deploys each contract
  under its alias (`counter`, `price`, `gate`, `resource`), and runs `reset` + persistent ledger verification.
- `reset-all` (or `reset <target>`, `reset` for `counter`, `reset-<fixture>`) uses `actor-b` to restore the exact initial
  state and checks both read-only invocation and persistent `contract-data`.
- `check-all` (or `check <target>`) verifies initial reset state read-only without mutating the ledger.
- `smoke-all` (or `smoke <target>`) exercises independent CLI interface checks across A and B (including the disabled trap on `gate`).
  Never run `smoke` or `reset` while transaction A is frozen.
- `verify-all` repeats `smoke-all -> reset-all -> check-all` twice from mutated/trapped states to confirm reset repeatability.
- `bindings` prints sanitized public actor addresses, contract IDs and Quickstart versions without exposing secrets.

The CLI config directory is `.secrets/quickstart` in this checkout. It is ignored by Git.
Use the aliases `actor-a`, `actor-b`, `counter`, `price`, `gate` and `resource` locally.
Never share that directory, seed material, signed envelopes or unfiltered logs.

To recover the public references manually after deployment, run

```sh
fixtures/scripts/quickstart.sh bindings
stellar --config-dir "$PWD/.secrets/quickstart" keys address actor-a
stellar --config-dir "$PWD/.secrets/quickstart" keys address actor-b
stellar --config-dir "$PWD/.secrets/quickstart" contract alias show counter \
  --rpc-url http://127.0.0.1:8000/rpc --network-passphrase 'Standalone Network ; February 2017'
```

## FX-01 counter fixture (`counter`)

```sh
fixtures/scripts/quickstart.sh deploy
fixtures/scripts/quickstart.sh reset
fixtures/scripts/quickstart.sh get
fixtures/scripts/quickstart.sh smoke
fixtures/scripts/quickstart.sh reset
```

| Call | Behavior |
| --- | --- |
| `set(value: u32) -> void` | Write persistent Symbol key `counter`. Reset uses `10`; B uses `20`. |
| `get() -> u32` | Read `counter`. Fails before initialization. |
| `increment() -> u32` | Add one, store and return the result, and emit topic Symbol `increment` with the new `u32` as data. |

For the preserved-envelope experiment, reset before each attempt. Prepare A's `increment()`
once in the runner. After freezing A, use B's `set(20)` and confirm the write to this
contract's persistent entry before submitting the saved A. Keep the no-B control separate.
Do not use `smoke`, redeploy or reset during an attempt.

## FX-02 price fixture (`price`)

The [price contract](contracts/price/src/lib.rs) provides return-value drift without failure:

```sh
fixtures/scripts/quickstart.sh deploy-price
fixtures/scripts/quickstart.sh reset-price
fixtures/scripts/quickstart.sh get-price
fixtures/scripts/quickstart.sh smoke-price
fixtures/scripts/quickstart.sh reset-price
```

| Call | Behavior |
| --- | --- |
| `set_price(value: u32) -> void` | Write persistent Symbol key `price`. Reset uses `100`; B uses `80`. |
| `get_price() -> u32` | Read persistent `price`. Fails before initialization. |
| `quote() -> u32` | Read `price`, emit `Quote { price }`, and return `price`. |

Unit tests: `cargo test --locked --manifest-path fixtures/contracts/price/Cargo.toml`

## FX-03 gate fixture (`gate`)

The [gate contract](contracts/gate/src/lib.rs) provides simulation success followed by an included trap failure:

```sh
fixtures/scripts/quickstart.sh deploy-gate
fixtures/scripts/quickstart.sh reset-gate
fixtures/scripts/quickstart.sh get-gate
fixtures/scripts/quickstart.sh smoke-gate
fixtures/scripts/quickstart.sh reset-gate
```

| Call | Behavior |
| --- | --- |
| `set_enabled(flag: u32) -> void` | Write persistent Symbol key `enabled` (`0` or `1`). Reset uses `1`; B uses `0`. |
| `is_enabled() -> u32` | Read persistent `enabled`. Fails before initialization. |
| `execute() -> u32` | Require `enabled == 1` (`"feature disabled"` trap if `0`), emit `Executed { state }`, and return `1`. |

Unit tests: `cargo test --locked --manifest-path fixtures/contracts/gate/Cargo.toml`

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
| `set_size(size: u32) -> u32` | Write a persistent `Bytes` entry (`payload`) of `size` bytes (max `65536`). Reset uses `32` (`0x61` repeated, `head == 97`); B uses `1024` or `4096`. |
| `get_size() -> u32` | Read `payload` length. Fails before initialization. |
| `touch_write() -> u32` | Read `payload`, increment its first byte, write the `Bytes` value back, emit `TouchWrite { len, head }`, and return `len`. |
| `get_head() -> u32` | Read byte `0` of `payload` as `u32`. |

See the [TMP-005 experiment record](evidence/TMP-005.md) for observed `writeBytes` and `instructions` exhaustion captures.

## Stop or start fresh

```sh
fixtures/scripts/quickstart.sh stop
```

Stopping removes the container and ledger. Repeat `start` and `setup-all`
to create a fresh ledger, fund the local identities again and redeploy the contracts.
See [EVIDENCE.md](../docs/EVIDENCE.md) for observed ledger records.
