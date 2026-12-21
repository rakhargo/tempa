# Acceptance criteria

These checks describe the planned behavior. The requirement IDs refer to the [scope](SCOPE.md).

| ID | Requirements | Test |
| --- | --- | --- |
| AC-01 | REQ-001–004, 008 | Load a local scenario through the CLI. Inspect the simulation ledger marker, prepared identity, typed return, events and predicted changes. Run core tests. |
| AC-02 | REQ-005–007 | Verify the exact signed bytes and hash of A after B changes the target state. Confirm that an unsuccessful or unconfirmed B stops the run. |
| AC-03 | REQ-009–011 | Compare outcomes, returns, events, state, ledger distance and diagnostics across successful, failed and partial captures. Explain missing fields. |
| AC-04 | REQ-012–016 | Test expected success and failure, inclusive return bounds, maximum absolute return drift, required and forbidden events, and expected state transitions. |
| AC-05 | REQ-017–020, 023 | Load and edit a scenario in the local Workbench. Inspect the baseline before confirming execution through the shared engine. |
| AC-06 | REQ-021–023 | Compare simulation and execution side by side. Show drift and assertion results separately. Check the export against the CLI report. |
| AC-07 | REQ-024–028 | Reproduce four distinct scenarios from a clean Quickstart setup. Check the [expected evidence](RESEARCH.md) for each. |
| AC-08 | REQ-029–030 | Generate readable and JSON reports. Demonstrate a passing run and an assertion failure in GitHub Actions. Test incomplete runs separately. |
| AC-09 | REQ-031–032 | Repeat the documented local setup. Record representative Stellar Testnet transactions and explain exclusions. |
| AC-10 | REQ-033–036 | Verify package and CLI installation, scenario authoring instructions, Workbench guide, a 3–5 minute demo and the evidence index. |

## Results

Each required assertion can pass, fail or remain indeterminate. A confirmed execution failure can satisfy an expected failure assertion.
A timeout or rejection cannot satisfy that assertion. Drift alone does not determine the verdict.

| CLI exit | Meaning |
| --- | --- |
| 0 | All required assertions pass, or the report-only run completes with NOT_EVALUATED. |
| 1 | At least one required assertion fails and evaluation completes. |
| 2 | An error interrupts the run or a required assertion remains indeterminate. This takes precedence over exit 1. |
