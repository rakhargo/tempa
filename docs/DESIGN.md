# Proposed design

The CLI and the local Workbench call one TypeScript core. The core owns each attempt from preparation through reporting.

## Scenario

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
