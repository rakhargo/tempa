# Scenario and runtime v1

Use the same core parser for scenario files, runtime inputs and future Workbench edits. Start with the [counter example](../fixtures/scenarios/fx-01.json).
Keep the scenario and the [public runtime aliases](../fixtures/scenarios/quickstart.runtime.json) in separate JSON files.
Version 1 supports a trusted local Quickstart ledger on protocol 30. The [network decision](EVIDENCE.md#dependency-decision) applies.

## Input and resolution

1. Call `parseScenario` and `parseRuntimeConfig` on the decoded JSON. Each object is strict and requires numeric `schemaVersion: 1` at the root.
2. Call `validateReferences` before resolving aliases. Use the local actor identity and contract alias for each referenced invocation.
3. Pass the public bindings to `resolveScenario`. Verify different source accounts, even if two aliases resolve to one key.
4. Verify the network identity and supported protocol before preparing a baseline. Keep the signing identity in the local process.

Both files require `network: "local"`. Runtime accepts only `http://127.0.0.1:<port>/rpc` with a canonical port from 1 to 65535.
Use the [Quickstart configuration](../fixtures/README.md) from the checkout root. Runtime maps `actors` to `{ "identity": "actor-a" }`
and `contracts` to `{ "alias": "counter" }`. Keep signing material and host commands out of both files.
The two actor references, CLI identities and resolved account addresses must be distinct.

The scenario contains `id`, `original` (A), `interleaver` (B) and optional `assertions`.
Each invocation specifies `actor`, `contract`, `method` and an ordered `args` array of up to 16 typed values.
References use 1–64 ASCII characters, starting with a letter or digit. Later characters may include underscores, hyphens and colons.
Local aliases omit colons. Method names start with a letter or underscore and use up to 32 letters, digits or underscores.
The parser rejects unknown fields, executable hooks and unsupported argument types.
Use public input values. The parser rejects Stellar seed strings. Keep all sensitive content outside test inputs.

## Quickstart examples

Run `fixtures/scripts/quickstart.sh setup-all` on a healthy standalone network.
Use `reset-all` and `check-all` before a fresh experiment. Each reserved `fixture:<alias>` must resolve to its matching alias.

| Example | A method | B method and u32 argument | Baseline after reset |
| --- | --- | --- | --- |
| [FX-01](../fixtures/scenarios/fx-01.json) · counter | `increment()` | `set(20)` | 11 |
| [FX-02](../fixtures/scenarios/fx-02.json) · price | `quote()` | `set_price(80)` | 100 |
| [FX-03](../fixtures/scenarios/fx-03.json) · gate | `execute()` | `set_enabled(0)` | 1 |
| [FX-04](../fixtures/scenarios/fx-04.json) · resource | `touch_write()` | `set_size(1024)` | 32 |

The [fixture signatures](../packages/core/src/scenario/fixtures.ts) also cover getters, reset methods and their arities.
The gate accepts 0 or 1. The resource entry accepts up to 65,536 bytes.
Custom local aliases outside the reserved fixture namespace use the same argument codec.
Validation checks their reference and method syntax. RPC simulation must verify the original invocation against the deployed ABI.
The runner must validate B against its own simulation before sending it.

## Typed values

Each value specifies exactly `type` and `value`. See the [SDK input codec](../packages/core/src/scenario/values.ts).
For example, `{"type":"u64","value":"9007199254740993"}` retains the exact integer.

| Type | Required JSON value |
| --- | --- |
| `u32`, `u64`, `u128` | Decimal string from 0 through 2^width − 1 |
| `i32`, `i64`, `i128` | Decimal string from −2^(width−1) through 2^(width−1) − 1 |
| `bool` | JSON boolean |
| `symbol` | 1–32 ASCII letters, digits or underscores |
| `string` | Well-formed text up to 1,024 UTF-8 bytes |
| `address` | Valid public Ed25519 account or contract address |

Integer strings exclude whitespace, leading zeros, plus signs, negative zero, fractions and exponents.
The SDK encoder uses exact integers for 64-bit and 128-bit values. Raw XDR, vectors and maps are outside v1 invocation input.

## Assertion declarations

Omit assertions or supply an empty list for a report-only scenario. Supply up to 64 declarations with unique IDs.
Each declaration has `id` and `type`. Event and state selectors use the original contract reference.

| Type | Additional fields |
| --- | --- |
| `expectedOutcome` | `value` is an included `SUCCESS` or `FAILED` outcome |
| `minReturn`, `maxReturn` | `value` is an inclusive typed integer bound |
| `maxReturnDrift` | `value` is a nonnegative typed integer for maximum absolute drift |
| `requireEvent`, `forbidEvent` | `contract`, ordered `topics` of up to four typed values, optional typed `data` |
| `expectedStateChange` | `contract`, typed `key`, `durability` (persistent or temporary), `kind` (created, updated or deleted), optional typed `before` and `after` |

Omit `before` for a creation and `after` for a deletion.
An update can declare a signed decimal string `delta` between −(2^128 − 1) and 2^128 − 1.
When both operands accompany a delta, their integer types must match and the difference must be exact.
The simulator reports `NOT_EVALUATED`. TMP-016 will evaluate these declarations against normalized evidence.

## Runtime limits

The runtime may omit the strict `limits` object or individual fields. Each value is a JSON integer.
The runner will use the resolved limits for a whole attempt. Edits after signing require a fresh attempt.

| Setting | Default | Inclusive bounds | Consumer |
| --- | ---: | --- | --- |
| `rpcTimeoutMs` | 5,000 | 1,000–30,000 | SDK calls and the explicit simulation request |
| `transactionTimeoutSeconds` | 120 | 30–300 | Transaction time bound set before simulation |
| `confirmationTimeoutMs` | 30,000 | 1,000–120,000 | Confirmation wait reserved for TMP-009 |

The runner owns the confirmation budget. Apply it separately to each submission when TMP-009 lands.
These settings accept integer JSON numbers. They cannot override fee policy, replace RPC methods or execute hooks.
The initial CLI prepares A once per simulation command. It discards the signed bytes when the process exits.
Confirmation limits govern waiting once the staged runner is available. A timeout leaves the submitted transaction's outcome unknown.
