# Contributing to Tempa

1. Find the task in [TASKS.md](TASKS.md). Check dependencies, open branches, pull requests and issues.
2. Start a short branch from current `main`. Use a name such as `chore/TMP-001-init-repo`.
3. Use a title such as `chore(repo): configure TypeScript [TMP-001]` for commits and pull requests.
4. Open a draft pull request early. Identify the owner, dependencies and affected interfaces. Request a reviewer when useful.
5. Include the exact test commands, results and remaining limitations. Follow the [evidence guide](EVIDENCE.md).
6. Check CI on the latest revision and resolve any review comments. An approving review is optional.
7. Merge through a pull request. Retarget any dependent pull requests before merging because GitHub deletes the source branch automatically. Verify the result on `main`.

Use GitHub issues for defects and blockers. Include reproduction steps and the affected task.
Coordinate shared type changes with the developer who consumes them. Assign one editor per interface.

## Task states

Use Backlog, Ready, In progress, Review, Done or Blocked. Check prerequisites and acceptance criteria before starting.
A stable draft interface can support early tests. Verify integration with real data before acceptance.
Mark a task Done only after merge and verification.
Link the merged change and its evidence in the task record.

## Publication checks

Keep local test settings in ignored files. Store only empty examples in source control.
Inspect staged content, commit metadata, reports and screenshots before publication.
Remove credentials, personal details, private planning notes and signed material that someone could reuse.
Use only test accounts. Obtain maintainer approval for releases.
