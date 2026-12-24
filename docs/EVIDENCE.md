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

## Recording a result

For each result, record the task, acceptance criteria, revision, environment, exact command, outcome and limitations.
For network tests, include the network, fixture and protocol versions, ledger markers and public transaction references where available.
Keep synthetic examples separate from observed results.

Review all output before publication. Remove credentials, local paths, private configuration and reusable signed data.
Use small sanitized captures for regression tests. Link larger public artifacts from the relevant pull request.
