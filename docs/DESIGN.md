# Proposed design

The CLI and the local Workbench call one TypeScript core. The core owns each attempt from preparation through reporting.

## Scenario

### Runner handoff (TMP-008)

Both interfaces must use the same scenario parser and alias resolution rules.
The scenario declares the two calls and assertions. The runtime configuration supplies local identities, aliases and limits.
Keep invocation arguments separate from normalized return and event evidence. The fixture inputs use exact decimal u32 strings.
TMP-010 owns the shared availability tags. TMP-009 owns the submission lifecycle and passes raw RPC data to the adapter.
An absent execution capture cannot establish that submission stopped. Inclusion can remain unknown after timeout or cancellation.

### Foundation review (TMP-007)

The [FX-01 example](../fixtures/scenarios/fx-01.json) and [runtime aliases](../fixtures/scenarios/quickstart.runtime.json)
are the starting point for TMP-008. Both use draft schema version 1.
Keep typed `u32` arguments as canonical decimal strings. Validate references and distinct resolved accounts before preparation.
The current CLI targets loopback standalone Quickstart on protocol 30.
Its baseline predicts a return. The baseline command discards the frozen envelope on exit.

TMP-008 must define the supported argument and assertion types, exact ranges, runtime limits and network selection.
The maintainers verified the [fixture interfaces](../fixtures/README.md) for TMP-008 through [PR #16](https://github.com/rakhargo/tempa/pull/16).
FX-02 uses `set_price(value: u32)`, `get_price() -> u32` and `quote() -> u32`. The quote emits `Quote` with the current price.
FX-03 uses `set_enabled(flag: u32)` with 0 or 1, `is_enabled() -> u32` and `execute() -> u32`.
An enabled call emits `Executed`. A disabled call traps. TMP-012 verified these interfaces in the reset harness.
TMP-009 must keep the signed envelope in memory across stages and confirm B’s relevant change before A submission.

A versioned JSON file identifies the network, contract, two test actors, invocations, typed arguments and assertions.
Resolve actor aliases locally. Reject unsupported networks, invalid values and identical source accounts before submission.
Keep keys outside scenario files and reports.

## Execution

1. Validate the scenario. Build A and simulate it once.
2. Assemble A from that response. Complete authorization and sign A.
3. Freeze the signed envelope in memory. Record its identity and baseline evidence.
4. Submit B from the second account. Require confirmed success and evidence of the relevant state change.
5. Verify the bytes and hash of A. Submit that envelope unchanged.
6. Poll for an included success or failure. Preserve the hash if the wait ends early.
7. Normalize the evidence. Evaluate drift and assertions separately. Generate one versioned report.

A pending submission does not establish inclusion. A timeout leaves the outcome unknown.
Cancellation stops the local wait. It cannot reverse a submission.
Changes to a prepared scenario require a new attempt.

## Evidence

The [baseline report](../packages/core/src/runner/baseline.ts) and [decoder](../packages/core/src/evidence/decode.ts)
use compatible availability tags. Consolidate `Evidence<T>` and `Observation<T>` through one shared definition during TMP-008 and TMP-010.
Keep raw field presence and typed XDR in the capture. A missing list is unavailable even when the SDK returns an empty list.
Use the included RPC status and v4 operation metadata for committed effects. Retain rolled-back events only as diagnostics.
TMP-010 must handle unknown metadata variants and malformed inputs explicitly. TMP-017 owns the versioned report and CLI exit behavior.
The current CLI leaves assertions unevaluated. [TMP-007 findings](EVIDENCE.md#tmp-007--foundation-review) cover the tested versions and remaining risks.

Use a version-specific adapter for RPC and XDR. Preserve field presence and the source of each observation.
Distinguish observed values, unavailable data and inapplicable fields. Keep empty lists distinct from missing fields.
Match operation changes by ledger key. Separate contract events from diagnostics, fees and sequence updates.
Use exact integers internally and typed decimal strings in JSON.

The classifier can report STATE_DRIFT, RETURN_DRIFT, EVENT_DRIFT, OUTCOME_DRIFT and RESOURCE_OR_TTL_DRIFT together.
Require evidence for each label. A generic failure cannot establish a resource or TTL cause.
For example, a counter can change from 20 to 21 when the prediction was 10 to 11.
The state differs, but an assertion that requires an increase of one still passes.

## Local Workbench

Bind the service to loopback. Validate the host, origin, session and input for each write.
Keep signing in the local service. Allow one active attempt and reject duplicate execution requests.
Show the baseline before the user confirms execution. Render and export the same report as the CLI.
