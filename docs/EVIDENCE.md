# Evidence index

Local fixture checks are recorded below. Scenario reports and release checks are pending.

## TMP-001 · Workspace checks

The local checks used Node.js 24.13.0, npm 11.6.2, TypeScript 7.1.2, Vitest 5.1.2 and Stellar SDK 17.5.0.

| Command | Local result |
| --- | --- |
| `npm ci --offline --no-audit --no-fund` | Installed from the lockfile with a populated npm cache |
| `npm run check` | Type check and build passed. All seven unit tests passed. |

The tests check configured network passphrases against SDK constants. They do not contact a network or verify RPC identity.
AC-01 still requires a working scenario and local simulation.

The [PR #1 baseline CI](https://github.com/rakhargo/tempa/actions/runs/50782396276) passed. PR #1 merged into `main` as [f9ba416](https://github.com/rakhargo/tempa/commit/f9ba41669820dfa156b6fe01e707b11d68403ea8).

## TMP-002 · Local Quickstart counter

The [setup and smoke checks](../fixtures/README.md) passed on two fresh protocol 30 ledgers and an independent Fedora Linux run.
The [run record](../fixtures/evidence/TMP-002.md) includes versions, commands, public actor and
contract IDs, confirmed transaction hashes and state readbacks. AC-01 and AC-09 remain open.

[Baseline CI](https://github.com/rakhargo/tempa/actions/runs/50822299823) passed on PR #3.
The [fixture changes](https://github.com/rakhargo/tempa/pull/3) merged as [1a1318f](https://github.com/rakhargo/tempa/commit/1a1318ff78c095a7deae0c2a744629bf7b755f78).

## TMP-003 · Preserved envelope

The [local experiment](../fixtures/evidence/TMP-003.md) passed a no-interleaver control, a controlled state change and two negative controls.
The original signed-byte and transaction hashes matched on both included originals.
The [sanitized capture](../fixtures/evidence/TMP-003.json) contains real simulation and execution fields for TMP-004.
The [baseline CI](https://github.com/rakhargo/tempa/actions/runs/50830603149) passed all 13 unit tests.
[PR #5](https://github.com/rakhargo/tempa/pull/5) merged into `main` as [480e35f](https://github.com/rakhargo/tempa/commit/480e35f1c640a04c5f9381d187979c53ae22a8be).

## TMP-004 · Evidence decoding

See the [investigation and local controls](../fixtures/evidence/TMP-004.md) and
[sanitized capture](../fixtures/evidence/TMP-004.json). The provisional decoder
and observation shape were reviewed and accepted.
The [baseline CI](https://github.com/rakhargo/tempa/actions/runs/51084379290) passed all 23 unit tests.
[PR #8](https://github.com/rakhargo/tempa/pull/8) merged into `main` as [1587da5](https://github.com/rakhargo/tempa/commit/1587da51e57ca4cd1d249fa252b409ffa570f805).

## TMP-008 · V1 input validation

The [validation record](../fixtures/evidence/TMP-008.md) covers the [scenario and runtime contract](SCENARIO.md).
All four reset fixtures passed local CLI validation and simulation. No attempt submitted either transaction.
The recorded assertions await TMP-016.

## TMP-006 · Initial schema and CLI

The [CLI verification](../fixtures/evidence/TMP-006.md) used the real FX-01 fixture on local Quickstart.
The baseline predicted 11 while the counter stayed at 10 and both account sequences stayed unchanged.
The [JSON baseline](../fixtures/evidence/TMP-006.json) is the observed report.
The four TMP-003 experiments passed again through the shared preparation function. All 45 unit tests passed.
With TMP-004 integrated, all 55 unit tests passed locally. The decoder read the captured CLI return, one state change and three diagnostic events.
The [combined baseline CI](https://github.com/rakhargo/tempa/actions/runs/51261180829) passed.
[PR #7](https://github.com/rakhargo/tempa/pull/7) merged into `main` as [0082afb](https://github.com/rakhargo/tempa/commit/0082afbd3cbf5d9e2830c25654f60335d8d2a0e7).

## TMP-005 · Resource-sensitive FX-04 behavior

The [FX-04 experiment](../fixtures/evidence/TMP-005.md) deployed the persistent `resource` contract on local Quickstart protocol 30 and ran six preserved-envelope attempts (`control`, `same_size`, `write_bytes_exceeded`, `instructions_exceeded`, `rejected_b`, `unconfirmed_b`), recorded in [TMP-005.json](../fixtures/evidence/TMP-005.json).
Control and same-size (`32` bytes) attempts succeeded (`invokeHostFunctionSuccess`), while entry growth by B (`1024` and `4096` bytes) produced included `FAILED` transactions with `invokeHostFunctionResourceLimitExceeded` and `sceBudget` / `scecExceededLimit` diagnostics for `writeBytes` (`1104` vs `112`) and `instructions` (`478563` vs `452936`).
Because the entry-size evidence was conclusive, no separate TTL-expiry fallback was needed.
All 60 unit tests passed locally, confirming conservative attribution on real captures, `TMP-004` trapped overflow controls and missing-evidence inputs.
The [baseline CI](https://github.com/rakhargo/tempa/actions/runs/51388094493) passed on the independently verified revision.
[PR #11](https://github.com/rakhargo/tempa/pull/11) merged as [352f6fc](https://github.com/rakhargo/tempa/commit/352f6fc119c7f785fd89a26dd698ab1de509eebd).

## TMP-007 · Foundation review

The [foundation checklist](READY.md#foundation-tmp-007) records the joint decision.
The following results cover a fresh Linux checkout of [c2131ff](https://github.com/rakhargo/tempa/commit/c2131ff740ebb3aca2a1507eb58c5ca31add9bfa).
The [main Baseline run](https://github.com/rakhargo/tempa/actions/runs/51620976705) passed on the same revision.
Both maintainers reproduced the foundation on `c2131ff` and agreed on the [scenario and evidence handoff](DESIGN.md#foundation-review-tmp-007).
See the [second installation record](https://github.com/rakhargo/tempa/issues/12#issuecomment-8055346216) and [joint review](https://github.com/rakhargo/tempa/pull/14#pullrequestreview-6503945213).

Fatih [approved the final checklist](https://github.com/rakhargo/tempa/pull/14#pullrequestreview-6507299973) on `7ebc8f5`.
[PR #14](https://github.com/rakhargo/tempa/pull/14) merged as [b79a45d](https://github.com/rakhargo/tempa/commit/b79a45d6774407a65758362619468dc394a32014).
The merged tree matched the reviewed revision and the [post-merge CI](https://github.com/rakhargo/tempa/actions/runs/51791014714) passed.

### Reproduction on macOS

Fatih reported a fresh macOS 27.2.1 arm64 clone with Node.js 24.13.0, npm 11.6.2, Rust 1.100.0 and Stellar CLI 30.0.1.
He ran `npm ci --no-audit --no-fund`, `npm run check` and `npm exec --offline -- tempa --help`.
Type checking, both workspace builds and all 60 tests across eight files passed.
Quickstart used protocol 30, RPC 30.0.1 and Captive Core v30.0.0.

- FX-01 validation and simulation predicted u32 11 at ledger 272987. JSON stdout matched the saved report.
- The four envelope cases returned 11 and 21, then stopped A in both negative controls.
- The read-only response omitted `stateChanges`. The failed simulation and included failure were distinct.
  The included failure landed at ledger 273014 with hash `aabb3c1206038ba5aa5f091da4efb59d67d123d4c104a03d5c88aae270dd52c9`.
- All six FX-04 attempts matched the expected outcomes. The references above belong to the macOS ledger.

### Reproduction on Linux

Fedora 44 x86_64 used Node.js 24.13.0, npm 11.6.2, TypeScript 7.1.2, Vitest 5.1.2, Stellar SDK 17.5.0,
Zod 4.6.7, Rust 1.100.0 with `wasm32v1-none` and Stellar CLI 30.0.1.
The initial and final Git status showed a clean checkout. The standard install enabled lifecycle scripts.
Type checking and both workspace builds passed. All 60 tests passed across eight files.

```sh
npm ci
npm run check
npm exec --offline -- tempa --help
fixtures/scripts/quickstart.sh start
fixtures/scripts/quickstart.sh health
for op in deploy reset get smoke reset get; do fixtures/scripts/quickstart.sh "$op" || exit 1; done
node scripts/spikes/preserved-envelope.mjs
node scripts/spikes/evidence-controls.mjs
npm exec --offline -- tempa validate fixtures/scenarios/fx-01.json --config fixtures/scenarios/quickstart.runtime.json
npm exec --offline -- tempa simulate fixtures/scenarios/fx-01.json --config fixtures/scenarios/quickstart.runtime.json --json --out artifacts/TMP-006.json > artifacts/stdout.json
cmp artifacts/TMP-006.json artifacts/stdout.json
fixtures/scripts/quickstart.sh get
for op in deploy-resource reset-resource get-resource smoke-resource; do fixtures/scripts/quickstart.sh "$op" || exit 1; done
node scripts/spikes/resource-ttl.mjs
fixtures/scripts/quickstart.sh get-resource
fixtures/scripts/quickstart.sh health
```

The [pinned Quickstart image](../fixtures/scripts/quickstart.sh) reported healthy at ledgers 32 and 136.
RPC 30.0.1 and Core v30.0.0 ran protocol 30 on the standalone network.
The [fixture instructions](../fixtures/README.md) reproduce the deployments.
Both Wasm digests matched the previous [counter](../fixtures/evidence/TMP-002.md) and [resource](../fixtures/evidence/TMP-005.md) records.

### Foundation checks on the fresh ledger

| Check | Observation |
| --- | --- |
| [Control](../fixtures/evidence/TMP-003.md) | A succeeded at ledger 67. The return, event and counter all showed 11. |
| Preserved A | B wrote 20 at ledger 69. A returned 21 at ledger 70. A had one simulation, identical signed bytes and the same hash at inclusion. |
| Submission guards | Rejected and unconfirmed B each stopped A. The trace recorded zero submissions of A for both cases. |
| [Decoder controls](../fixtures/evidence/TMP-004.md) | The v4 metadata showed the counter change from 20 to 21. The read-only simulation omitted state changes. The trap produced an included failure at ledger 78 after B wrote at 77. Synthetic missing and empty arrays were checked separately. |
| [Resource limits](../fixtures/evidence/TMP-005.md) | Both controls succeeded. At ledger 129, A exceeded the write budget (1,104 vs 112 bytes). At ledger 132, it exceeded the instruction budget (478,563 vs 452,936). The decoder identified each from result and metadata XDR. The diagnostic evidence resolved the cause, so the TTL fallback was unnecessary. |
| [CLI baseline](../fixtures/evidence/TMP-006.md) | The CLI predicted u32 11 at ledger 80. JSON stdout and the report matched exactly. The counter stayed at 10. Assertions remained unevaluated. |

Local transaction hashes for this disposable ledger:

| Case | A transaction hash |
| --- | --- |
| Control | `71fbf7f9782aeab40c235a856356fa5d9df9450506749c31c785a41c7c226f47` |
| Interleaved | `c373e2e2c8d7ced9f5ea1ec3929111f06398794d82cbc6fa08f7c878d1471756` |
| Included failure | `d012c14b5cc5912d906d727d88a70b8a0db250f8cc17603307b3fe098496aee4` |
| Write limit | `bc0e9e33e20760c33dc26e2da4b0f38d408aed43aadf12e0d21eaf965d20f7db` |
| Instruction limit | `e51d1e1e193a35b6896b4cf04784f68ba3ffa348246deda79b28e57bf6b62402` |

### Review outcome and limits

- Both maintainers agreed to consolidate the availability tags in TMP-008 and TMP-010.
  Preserve typed XDR and field presence. Use operation events for committed contract effects.
  Mark malformed data and unsupported metadata variants as unavailable with a reason.
  The CLI slice supports local FX-01 and typed u32 values. The v4 decoder needs further checks for other metadata versions.
- The controls reproduce write and instruction exhaustion on the pinned network. Other protocol versions may change the limits or diagnostics.
  The price and flag cases still require integrated runner tests. Testnet coverage remains pending.

### Dependency decision

Both maintainers accept the current lockfile only for development against trusted, local Quickstart on protocol 30.
The runtime audit (`npm audit --omit=dev`) reported two high-severity entries on one dependency path.
Stellar SDK 17.5.0 pins Axios 1.20.0. See [the review in #12](https://github.com/rakhargo/tempa/issues/12#issuecomment-8055346216).
The CLI checks the loopback URL and network identity. Simulation uses fetch with redirects disabled.
The SDK still handles network identification, version lookup and account reads.

TMP-008 must retain the local boundary. Before enabling Testnet or external RPC, the runner owner must
verify a compatible patched dependency or replace the affected HTTP calls with an allowlisted transport that rejects redirects.
Check the resulting dependency tree, repeat the runtime audit and test the transport and local scenarios before expansion.
The foundation decision covers local development only. The audit findings remain open.

## TMP-012 · Repeatable fixture harness

The [unified Quickstart harness](../fixtures/scripts/quickstart.sh) and four Soroban fixture contracts (`counter`, `price`, `gate`, `resource`) passed local protocol 30 repeatability and preserved-envelope checks recorded in [TMP-012.md](../fixtures/evidence/TMP-012.md) and [TMP-012.json](../fixtures/evidence/TMP-012.json).
Two full dirty/trapped -> `reset-all` -> `check-all` passes restored every fixture state identically (`counter = 10`, `price = 100`, `gate = 1`, `resource = 32 bytes / head 97`), `cargo test --locked` passed for `price` (3/3) and `gate` (4/4), and preserved-envelope checks verified `FX-02` return drift (`100 -> 80`) and `FX-03` included trap failure (`invokeHostFunctionTrapped`) alongside `FX-01` and `FX-04`.

## Recording a result

For each result, record the task, acceptance criteria, revision, environment, exact command, outcome and limitations.
For network tests, include the network, fixture and protocol versions, ledger markers and public transaction references where available.
Keep synthetic examples separate from observed results.

Review all output before publication. Remove credentials, local paths, private configuration and reusable signed data.
Use small sanitized captures for regression tests. Link larger public artifacts from the relevant pull request.
