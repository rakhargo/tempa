# Verification criteria

Both maintainers review the [evidence](EVIDENCE.md) for each checkpoint.
Record a result of Passed, Conditional or Blocked. Identify any assumptions that still need tests.
Keep dependent work blocked until the relevant checks pass.

## Foundation (TMP-007)

**Conditional.** The [Linux verification](EVIDENCE.md#tmp-007--foundation-review) passed on `c2131ff`.
We still need the second clean checkout result and joint review of the draft formats and open risks.
Hold TMP-008, TMP-010 and TMP-012 until both maintainers record the decision.

- [ ] Both maintainers can install, build, check types and run unit tests from a clean checkout.
- [x] CI passes. Record tool versions, Quickstart health, protocol versions and fixture deployment steps.
- [x] A succeeds in a control run without B.
- [x] B changes the target state. A retains the same signed bytes and hash with no second simulation.
- [x] Tests show that a failed or unconfirmed B prevents submission of A.
- [x] Decode returns, events and a state change. Include a confirmed failure and missing data controls.
- [x] Confirm the resource or TTL case with diagnostics. Record a fallback experiment if the cause remains unclear.
- [ ] Review the scenario and evidence formats, supported versions and remaining dependencies.

## Runner (TMP-014)

Verify the local CLI against Quickstart. Inspect normalized evidence, reset behavior and failure paths.
Check the local API against the same interface. Label sample data for the UI.

## Integrated workflow (TMP-021)

Reproduce the four [scenarios](RESEARCH.md). Compare CLI and Workbench reports for the same inputs.
Record discrepancies and unresolved acceptance checks.

## Release (TMP-028)

Verify AC-01 through AC-10 from a clean installation. Check CI examples, Testnet references, documentation and the demo.
Publish only after maintainer approval. Verify the release links.
