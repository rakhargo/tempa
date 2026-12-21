# Experiments

The following cases are proposals. Use two test accounts on local Quickstart.
Reset the fixture before each run. Keep a control without B for comparison.

| Scenario | Experiment | Evidence to collect |
| --- | --- | --- |
| FX-01 | A increments a counter. B changes its value from 10 to 20. | Compare the predicted change of 10 to 11 with the actual change of 20 to 21. |
| FX-02 | A reads a price. B changes it from 100 to 80. | Confirm success with a different return. A minimum of 90 should fail. |
| FX-03 | A requires an enabled flag. B disables it. | Confirm an included failure after a successful simulation. Rule out a submission error. |
| FX-04 | B increases the size of an entry that A writes. | Collect resource declarations, results and diagnostics. If inconclusive, test a controlled expiry case separately. |

## Validation sequence

1. SPK-01 — Trace simulation, assembly, signing and submission. Verify the identity of A at each relevant step.
2. SPK-02 — Confirm the mutation by B. Repeat with a failed B and verify that A stays local.
3. SPK-03 — Compare raw and parsed simulation fields. Include no-event, no-change and failed simulation controls.
4. SPK-04 — Decode successful and failed transaction metadata. Match an actual operation change to the fixture state.
5. SPK-05 — Compare the resource case to its control. Record the result code and any diagnostic limitations.

## Stellar references

- [Transaction simulation](https://developers.stellar.org/docs/learn/fundamentals/contract-development/contract-interactions/transaction-simulation)
- [Simulation fields](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/simulateTransaction)
- [Transaction submission](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/sendTransaction) and [lookup](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction)
- [Ledger metadata](https://github.com/stellar/stellar-xdr/blob/curr/Stellar-ledger.x) and [state archival](https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage/state-archival)
