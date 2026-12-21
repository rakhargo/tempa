# Tempa

Tempa is a testkit for Stellar developers who want to check how a change in ledger state affects a Soroban transaction.

**Development status** — The project is in early development. The scenario runner and Workbench are planned features.

## What does Tempa test?

Suppose a contract simulation returns 100. Before submission, another transaction changes a stored price.
The original transaction still succeeds, but it returns 80. Did the application meet its requirements?

| Check | Result in this example |
| --- | --- |
| Did the return value change? | Yes, from 100 to 80 |
| Did execution succeed? | Pass |
| Did the return value meet a minimum of 90? | Fail |

The difference between simulation and execution is *drift*. Each assertion checks a separate application rule.
This example illustrates the intended behavior. See the [evidence index](docs/EVIDENCE.md) for test results.

## How a scenario works

1. Simulate transaction A once. Prepare and sign A with that simulation result.
2. Save the exact signed transaction and its hash.
3. Use a second account to submit transaction B. Confirm that B changed the relevant state.
4. Submit the saved A without another simulation. Compare the result with the original prediction.

The CLI and the local Workbench will use the same TypeScript engine.
The target environments are local Stellar Quickstart and Stellar Testnet.

## Development setup

Use Node.js 24.13.0 and npm 11.6.2. If you use nvm, run `nvm install` in the repository root.
Check the versions with `node --version` and `npm --version`. To select the pinned npm version under nvm, run `npm install --global npm@11.6.2`.

```sh
npm ci
npm run check
```

The check runs `npm run typecheck`, `npm run build` and `npm test` in order.
The unit tests use local SDK constants and synthetic transports. They require no account, keys or RPC service.
The core and CLI packages build into their respective `dist` directories.

## Local CLI preview

Set up the [Quickstart counter fixture](fixtures/README.md) and select the documented Stellar CLI and Rust versions.
From the repository root, run:

```sh
npm run build
npm exec -- tempa validate fixtures/scenarios/fx-01.json --config fixtures/scenarios/quickstart.runtime.json
npm exec -- tempa simulate fixtures/scenarios/fx-01.json --config fixtures/scenarios/quickstart.runtime.json --json
```

The CLI resolves the local fixture aliases, validates the scenario and prepares the original baseline using the shared core.
It reports the predicted return, simulation fields and prepared transaction identity.
It neither submits transactions nor evaluates assertions at this stage. Its signed envelope stays in memory until the process exits.
Add `--out <file>` to save the baseline JSON.
The [draft schema and verification results](fixtures/evidence/TMP-006.md) describe the supported inputs.

## Project documentation

- [Scope](docs/SCOPE.md) and [acceptance criteria](docs/PRD.md)
- [Technical design](docs/DESIGN.md) and [experiments](docs/RESEARCH.md)
- [Roadmap](docs/ROADMAP.md), [tasks](docs/TASKS.md) and [status](docs/STATUS.md)
- [Contribution guide](docs/CONVENTIONS.md) and [verification checklist](docs/READY.md)

## License

[MIT](LICENSE)
