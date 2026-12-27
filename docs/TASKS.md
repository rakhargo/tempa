# Engineering tasks

Use the IDs in branches, commits and pull requests. The other maintainer reviews each task.
See the [roadmap](ROADMAP.md) for milestones and the [acceptance criteria](PRD.md) for expected results.
Check open pull requests for work in progress. Dependency numbers refer to TMP IDs.

| Task | Change | Depends on | Owner | Status |
| --- | --- | --- | --- | --- |
| TMP-001 | Initialize repository and TypeScript workspace | — | @rakhargo | Done |
| TMP-002 | Bootstrap local Quickstart and minimal fixture setup · [evidence](../fixtures/evidence/TMP-002.md) | — | @Fatihmaull | [Done](https://github.com/rakhargo/tempa/pull/3) |
| TMP-003 | Prove preserved-envelope and controlled A/B flow · [evidence](../fixtures/evidence/TMP-003.md) | 001, 002 | @rakhargo | [Done](https://github.com/rakhargo/tempa/pull/5) |
| TMP-004 | Prove evidence availability and XDR decoding · [investigation](../fixtures/evidence/TMP-004.md) | 003 | @Fatihmaull | [Done](https://github.com/rakhargo/tempa/pull/8) |
| TMP-005 | Validate resource-sensitive or TTL case · [evidence](../fixtures/evidence/TMP-005.md) | 003 | @Fatihmaull | [Done](https://github.com/rakhargo/tempa/pull/11) |
| TMP-006 | Establish initial core schema and CLI simulation slice · [evidence](../fixtures/evidence/TMP-006.md) | 001, 002 | @rakhargo | [Done](https://github.com/rakhargo/tempa/pull/7) |
| TMP-007 | Verify the foundation and document unresolved assumptions · [checkpoint](READY.md#foundation-tmp-007) | 003, 004, 005, 006 | @rakhargo | [Done](https://github.com/rakhargo/tempa/pull/14) |
| TMP-008 | Finalize validated v1 scenario and runtime contract · [verification](../fixtures/evidence/TMP-008.md) | 007 | @rakhargo | [Review](https://github.com/rakhargo/tempa/pull/20) |
| TMP-009 | Production shared staged transaction runner | 008 | @rakhargo | Backlog |
| TMP-010 | Normalize simulation and actual evidence | 007 | @Fatihmaull | Ready |
| TMP-011 | Harden lifecycle, control and failure-path tests | 009 | @Fatihmaull | Backlog |
| TMP-012 | Build repeatable fixture setup/reset harness · [evidence](../fixtures/evidence/TMP-012.md) | 002, 007 | @Fatihmaull | [Done](https://github.com/rakhargo/tempa/pull/16) |
| TMP-013 | Scaffold local Workbench service and shared stage interface | 008 | @rakhargo | Backlog |
| TMP-014 | Verify the runner and normalized CLI output together | 009, 010, 011, 012, 013 | @rakhargo | Backlog |
| TMP-015 | Implement pure drift comparison/classification | 010, 014 | @Fatihmaull | Backlog |
| TMP-016 | Implement safety assertion evaluator | 010, 014 | @rakhargo | Backlog |
| TMP-017 | Finalize canonical report and CLI exit behavior | 015, 016 | @rakhargo | Backlog |
| TMP-018 | Finalize four reproducible fixture scenarios | 009, 012, 014 | @rakhargo | Backlog |
| TMP-019 | Build visual scenario and staged execution workflow | 013, 014 | @Fatihmaull | Backlog |
| TMP-020 | Build visual comparison, assertions and export | 017, 019 | @Fatihmaull | Backlog |
| TMP-021 | Verify the complete local workflow | 015, 016, 017, 018, 019, 020 | @rakhargo | Backlog |
| TMP-022 | Run final local acceptance and fix integrated defects | 021 | @Fatihmaull | Backlog |
| TMP-023 | Build and validate release candidate packages | 021 | @rakhargo | Backlog |
| TMP-024 | Verify GitHub Actions pass/fail workflow | 017, 018, 021 | @rakhargo | Backlog |
| TMP-025 | Representative applicable Stellar Testnet validation | 018, 021 | @rakhargo | Backlog |
| TMP-026 | Complete developer setup, scenario and Workbench documentation | 021 | @Fatihmaull | Backlog |
| TMP-027 | Prepare final evidence index and 3–5 minute demonstration | 022, 023, 024, 025, 026 | @Fatihmaull | Backlog |
| TMP-028 | Verify the release and publish approved artifacts | 022, 023, 024, 025, 026, 027 | @rakhargo | Backlog |

## Verification

Both maintainers review the [checkpoints](READY.md). Link results in the [evidence index](EVIDENCE.md).

| Acceptance group | Tasks |
| --- | --- |
| AC-01 | TMP-001, 002, 006, 008, 014, 022 |
| AC-02 | TMP-003, 009, 011, 014, 022 |
| AC-03 | TMP-004, 010, 015, 022 |
| AC-04 | TMP-016, 017, 022 |
| AC-05 | TMP-013, 019, 021, 022 |
| AC-06 | TMP-020, 021, 022 |
| AC-07 | TMP-005, 012, 018, 021, 022 |
| AC-08 | TMP-017, 022, 024 |
| AC-09 | TMP-002, 012, 024, 025, 026 |
| AC-10 | TMP-023, 026, 027, 028 |
