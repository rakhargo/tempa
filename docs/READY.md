# Verification criteria

All checkpoints await verification. Both maintainers review the [evidence](EVIDENCE.md).
Record a result of Passed, Conditional or Blocked. Identify any assumptions that still need tests.
Keep dependent work blocked until the relevant checks pass.

## Foundation (TMP-007)

- [ ] Both maintainers can install, build, check types and run unit tests from a clean checkout.
- [ ] CI passes. Record tool versions, Quickstart health, protocol versions and fixture deployment steps.
- [ ] A succeeds in a control run without B.
- [ ] B changes the target state. A retains the same signed bytes and hash with no second simulation.
- [ ] Tests show that a failed or unconfirmed B prevents submission of A.
- [ ] Decode returns, events and a state change. Include a confirmed failure and missing data controls.
- [ ] Confirm the resource or TTL case with diagnostics. Record a fallback experiment if the cause remains unclear.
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
