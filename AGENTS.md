# Working on Tempa

Read [status](docs/STATUS.md), [tasks](docs/TASKS.md) and the [contribution guide](docs/CONVENTIONS.md).
Check the current branch, local changes, open pull requests and task dependencies before editing.
Use one task branch per change. Preserve other contributors' work.

## Transaction rules

- Run tests only on local Quickstart or an explicitly selected Testnet environment. Exclude Mainnet.
- Use separate test accounts for A and B. Simulate A once. Sign and freeze A before B.
- Verify the signed bytes and hash before submission. Never rebuild or simulate the frozen transaction again.
- Stop if B fails or its state change lacks confirmation. Test the control case without B separately.
- Distinguish an included failure from rejection, timeout and cancellation. Cancellation only stops local processing.
- Share the runner, evidence, assertions and report across both interfaces. Keep signing inside the local process.
- Preserve exact integers and typed evidence. Report missing evidence explicitly. Never infer a passing assertion from missing data.

## Review

Check the [verification criteria](docs/READY.md) for the affected feature.
Record commands, versions, results and limitations. Label synthetic data.
Only use real runs to verify network behavior. Require passing CI on the current pull request revision before merge. Request independent review when useful.

Review every staged file, commit message, log and attachment for publication.
Exclude private notes, contact details, credentials, raw signing material and reusable signed transactions.
Keep private source documents outside the repository.
