# Fatih — Contributor brief

Fatih (@Fatihmaull) owns the local fixtures, evidence decoding, drift analysis and Workbench UI. Rakha (@rakhargo) reviews these changes.

Tempa is a Soroban testkit. It simulates transaction A, freezes its signed envelope, confirms the state change from transaction B and submits the original A. The CLI and local Workbench share the same TypeScript core.

## Getting started

1. Accept the collaborator invitation for [rakhargo/tempa](https://github.com/rakhargo/tempa).
2. Clone the repository into your own workspace.
3. Review [TMP-001](https://github.com/rakhargo/tempa/pull/1), including the workspace checks and SDK versions. Give Rakha your independent review.
4. Read [AGENTS.md](../AGENTS.md), the [status](STATUS.md), [task register](TASKS.md), [contribution guide](CONVENTIONS.md), [technical design](DESIGN.md) and [verification criteria](READY.md).
5. Check the open pull requests, branches and issues for your task. Start TMP-002 on its own branch.

```sh
git clone https://github.com/rakhargo/tempa.git
cd tempa
git fetch origin
git switch -c feat/TMP-002-quickstart-fixtures origin/main
```

Use an existing task branch if one already exists. The [development setup](../README.md) lists the pinned Node.js and npm versions once TMP-001 is available in your checkout.

TMP-002 can begin independently of TMP-001. Coordinate any changes to shared workspace files with Rakha before editing them.

## Foundation tasks

### TMP-002 — Quickstart and minimal fixtures

Set up a reproducible local Stellar Quickstart network.

- Pin the compatible Quickstart image or digest and record the RPC, Core, protocol and Rust/Soroban toolchain versions.
- Verify network health. Deploy and initialize a minimal Soroban fixture.
- Fund two isolated local test accounts for actors A and B. Keep their signing keys local.
- Document the start, deploy, initialize and reset commands. Verify the commands by running them.
- Share the contract ID, non-secret actor references, fixture methods and setup steps with Rakha. Agree on the fixture interface for TMP-003.

Acceptance requires actual network and fixture evidence. Use the [experiments](RESEARCH.md) as the reference for the proposed contract behavior.

### TMP-004 — Evidence and XDR decoding

Prepare the decoder and tests against an agreed provisional interface while Rakha works on TMP-003.

- Compare raw RPC field presence with the parsed SDK output.
- Decode a successful return, contract events and at least one operation-scoped state change. Record the transaction metadata variant and include evidence from an included failure.
- Test missing fields, observed empty collections and inapplicable fields separately. Include no-event, no-mutation and failed simulation controls where applicable.
- Keep exact integers and typed ledger keys. Separate contract events from diagnostics and transaction bookkeeping.
- Share sanitized regression captures, decoding results and limitations.

Complete acceptance after TMP-003 supplies real execution evidence.

### TMP-005 — Resource-sensitive or TTL behavior

Prepare a fixture where B increases the size of an existing entry that A will write. Compare the preserved-A execution with a control run.

Collect the prepared resource declarations, actual result code and available diagnostics. Attribute the outcome to resource limits only when the evidence supports it. If the experiment is inconclusive, document the result and investigate a specific TTL fallback.

Preparation can overlap with TMP-003. Final acceptance requires a real run through the preserved-envelope flow.

### TMP-007 — Foundation checkpoint

Review the [foundation criteria](READY.md) with Rakha. Reproduce the setup and review the preserved-envelope proof, decoder results and resource case. Record the evidence, confirmed versions, unresolved assumptions and gate decision.

## Subsequent milestones

| Milestone | Fatih's responsibilities |
| --- | --- |
| Runner | TMP-010 evidence normalization, TMP-011 lifecycle and failure-path tests, TMP-012 reusable fixture setup/reset, joint TMP-014 review |
| Integrated workflow | TMP-015 drift classification, TMP-019 Workbench scenario and execution UI, TMP-020 comparison, assertions and export UI, joint TMP-021 review |
| Release | TMP-022 local end-to-end acceptance, TMP-026 developer documentation, TMP-027 demo and evidence index, joint TMP-028 review |

Start each task when its prerequisites or agreed interfaces are available. The [task register](TASKS.md) defines the exact dependencies.

## Shared interfaces

Rakha owns the transaction runner, scenario validation, Workbench API, assertion evaluator, report model, CLI, CI and release.
Agree on shared SDK types, fixture methods and evidence/report formats before making interface changes.
Use versioned synthetic reports for UI development. Verify the final UI against real reports from the shared engine. Keep transaction execution and signing inside the local core.

## Working agreement

- Use local Quickstart for foundation tests. Keep Mainnet excluded.
- Preserve the signed bytes and hash of A. Simulate A once. Confirm B's state change before submitting A.
- Open a draft PR early for each task. Record the task ID, reviewer, commands, environment versions and results.
- Inspect every published artifact for private information, credentials and reusable signed transaction data.
- Request Rakha's review. Check CI against the current PR revision before merge.
- Link actual evidence in [EVIDENCE.md](EVIDENCE.md). Record blockers and their effects in the task register or an issue.

Begin with TMP-002. Share the first working fixture and setup instructions so Rakha can start the A/B experiment.
