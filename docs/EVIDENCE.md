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
The second maintainer's clean checkout result and format review are pending in [issue #12](https://github.com/rakhargo/tempa/issues/12).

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

### Open decisions

- Both maintainers must verify the [scenario and evidence handoff](DESIGN.md#foundation-review-tmp-007).
  The CLI slice supports local FX-01 and typed u32 values. The v4 decoder needs further checks for other metadata versions.
- The controls reproduce write and instruction exhaustion on the pinned network. Other protocol versions may change the limits or diagnostics.
  The price and flag cases still require integrated runner tests. Testnet coverage remains pending.
- Record a dependency risk decision before widening network access. The Linux install reported two high-severity dependency findings.
  A successful build alone does not resolve them.

## Recording a result

For each result, record the task, acceptance criteria, revision, environment, exact command, outcome and limitations.
For network tests, include the network, fixture and protocol versions, ledger markers and public transaction references where available.
Keep synthetic examples separate from observed results.

Review all output before publication. Remove credentials, local paths, private configuration and reusable signed data.
Use small sanitized captures for regression tests. Link larger public artifacts from the relevant pull request.
