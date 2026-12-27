# Project status

TMP-001 is complete. The TypeScript workspace and baseline checks merged in [PR #1](https://github.com/rakhargo/tempa/pull/1). See the [setup instructions](../README.md).
TMP-002 is complete. The local Quickstart and counter fixture merged in [PR #3](https://github.com/rakhargo/tempa/pull/3) and passed independent verification.
TMP-003 is complete. The local preserved-envelope proof passed on FX-01 and merged in [PR #5](https://github.com/rakhargo/tempa/pull/5).
See the [capture and reproduction steps](../fixtures/evidence/TMP-003.md).
TMP-004 is complete. The provisional decoder and included-failure evidence merged in [PR #8](https://github.com/rakhargo/tempa/pull/8).
TMP-006 is complete. The initial CLI and shared preparation merged in [PR #7](https://github.com/rakhargo/tempa/pull/7).
TMP-005 is complete. [PR #11](https://github.com/rakhargo/tempa/pull/11) merged after independent reproduction of the six FX-04 cases.
TMP-007 passed all eight [foundation checks](READY.md#foundation-tmp-007) for local protocol 30.
[PR #14](https://github.com/rakhargo/tempa/pull/14) merged as [b79a45d](https://github.com/rakhargo/tempa/commit/b79a45d6774407a65758362619468dc394a32014).
TMP-012 is complete. [PR #16](https://github.com/rakhargo/tempa/pull/16) added the four-fixture harness and passed [independent reset checks](../fixtures/evidence/TMP-012.md#independent-reproduction).
TMP-008 and TMP-010 share the scenario and evidence handoff. TMP-009 depends on TMP-008.
The [v1 scenario contract](SCENARIO.md) is in [review for TMP-008](https://github.com/rakhargo/tempa/pull/20). It defines shared inputs for the core, CLI and Workbench.
The [dependency decision](EVIDENCE.md#dependency-decision) requires mitigation before Testnet access.

- Check the [task register](TASKS.md) for owners and dependencies.
- Check the [verification criteria](READY.md) before starting work that depends on the runner.
- See [evidence](EVIDENCE.md) for test results and limitations.
