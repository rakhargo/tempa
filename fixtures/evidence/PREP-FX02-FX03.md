# Early prep · FX-02 (`price`) and FX-03 (`gate`)

Status: early preparation for [TMP-012](../../docs/TASKS.md) (`TMP-012` remains blocked on `TMP-007`). Shared TypeScript interfaces, CLI schemas, `docs/TASKS.md` and `fixtures/scripts/quickstart.sh` are intentionally left unchanged on this branch.

## Contracts

1. **FX-02 (`price`):** [lib.rs](../contracts/price/src/lib.rs) — 847-byte optimized Wasm (`66aa1570faebe711842d8c92fee1c684801564cc5df748cb44f0933265d843ea`)
   - `set_price(value: u32) -> void`: writes persistent Symbol key `price`.
   - `get_price() -> u32`: reads persistent `price` (`"price not initialized"` if unset).
   - `quote() -> u32`: reads `price`, emits `Quote { price }`, and returns `price`.
2. **FX-03 (`gate`):** [lib.rs](../contracts/gate/src/lib.rs) — 882-byte optimized Wasm (`9a38a64367bf8cb3feb8211809598a2898472d69a91a61d45366e95a25a2a9ab`)
   - `set_enabled(flag: u32) -> void`: writes persistent Symbol key `enabled` (`0` or `1`, matching the `u32` schema input).
   - `is_enabled() -> u32`: reads persistent `enabled` (`"flag not initialized"` if unset).
   - `execute() -> u32`: requires `enabled == 1` (`"feature disabled"` trap if `0`), emits `Executed { state }`, and returns `1`.

## Reproduction

```sh
cargo test --locked --manifest-path fixtures/contracts/price/Cargo.toml
cargo test --locked --manifest-path fixtures/contracts/gate/Cargo.toml
fixtures/scripts/prep-fx02-fx03.sh deploy
fixtures/scripts/prep-fx02-fx03.sh reset
fixtures/scripts/prep-fx02-fx03.sh smoke
fixtures/scripts/prep-fx02-fx03.sh reset
npm run check
node scripts/spikes/fx02-fx03-prep.mjs
```

## Observed Quickstart results (Protocol 30)

Tested on 24 December 2026 against RPC `30.0.1` (`6b6ec60c8bde5a93984b6290065d3882d384b25d`), Captive Core `v30.0.0`, Protocol `30`, Node.js `24.13.0`, npm `11.6.2`, Rust/Cargo `1.100.0`, Stellar CLI `30.0.1`, `soroban-sdk` `30.1.0`:

- Actors: `actor-a` (`GCUPQ67DDH7LWVQRE7MZIHCVO3YI5ZPGYNPNVF4OSIKBFSZ4QOYSMOUV`), `actor-b` (`GATEN53OVIPFSOAHU5BPNVYNJU3LQH3TT3G3UUKHYLSOEAZ6ABELOLRQ`)
- Contracts: `price` (`CA54TK7LQZXVQ2T6NJCM5HAMCRMFYYFMPJTNVN6S2EYE3FE4FH2JQDPE`), `gate` (`CD2KTU54SPI6VLWB5GKBO6XDCHGSVP367U26GECTPCITOEMONMC5DGH3`)

| Fixture & Attempt | B action | Outcome A (Ledger) | Predicted → Actual | Result code |
| --- | --- | --- | --- | --- |
| `FX-02.control` | None | `SUCCESS` (222839) | `100 → 100` | `invokeHostFunctionSuccess` |
| `FX-02.interleaved` | `set_price(80)` (222841) | `SUCCESS` (222842) | `100 → 80` | `invokeHostFunctionSuccess` |
| `FX-02.rejected_b` | Unsigned `ERROR` | Stopped before A | `100 → -` | — |
| `FX-02.unconfirmed_b` | Zero poll budget (222846) | Stopped before A | `100 → -` | — |
| `FX-03.control` | None | `SUCCESS` (222849) | `1 → 1` | `invokeHostFunctionSuccess` |
| `FX-03.interleaved` | `set_enabled(0)` (222851) | `FAILED` (222853) | `1 → FAILED` | `invokeHostFunctionTrapped` |
| `FX-03.rejected_b` | Unsigned `ERROR` | Stopped before A | `1 → -` | — |
| `FX-03.unconfirmed_b` | Zero poll budget (222857) | Stopped before A | `1 → -` | — |

| Attempt | Original transaction hash | Signed envelope SHA-256 |
| --- | --- | --- |
| `FX-02.control` | `811fdf85c7035e102b3233424388ce3e7b743f91b7b9651503ca80a7f6812c7d` | `e78cae2f7290d1271a276dad831e6573f9dfd18ec57c86d9c50db5aecdfd513a` |
| `FX-02.interleaved` | `25aae7bcbda2cad56730750b06afb85ce5c202a15632b304ea6567632f0bf90b` | `24b7bc48139058e9a4c0d60982ace428b6a9e839dd1531a40597b3bea32e9c90` |
| `FX-02.rejected_b` | `dd755422d87dabdc072fc0e6b96067119c4eb62d94242e54ab92df2875c7bf2e` | `c98620a2c17b6efc8e12dfc6ebf16835214bb1c81113e9a308be976e5ec58183` |
| `FX-02.unconfirmed_b` | `fc4075c00f3a328c37ee2241455d216292a81bafe7fb35f5a584dbaecd8f4a5a` | `a78a7847ef031345ce7da75316c764b1a367a4aee2f017ce1e4430631aaf82f7` |
| `FX-03.control` | `cc8c03f3c71805b6a5e84afdda060db71ecb1003f2c9f56bfa8797e052121cc0` | `7f3759ee19908f3ee4ebec2b68075ec48cfe52815d29b37690d77dea0ff33870` |
| `FX-03.interleaved` | `45eb0e245579b2b923d6cf37aa7601a01d544271fdff706bb0dff14a072b6127` | `0fa7623f5e5d9b923eaf5378e74051b2ccaa05a676708cab6b4e7f5763a6db88` |
| `FX-03.rejected_b` | `9317cfd76e6058ce64ce17aff5dc77c46731889e400f98b84876dc5a69a639bd` | `7d18eed37937f699664908cfdeee40cad9952203f6c149baf2af89a7e369ebb7` |
| `FX-03.unconfirmed_b` | `1104c7de95993dd901dd99664656a1344dc7b0ad6d601d1719ba7b18f0211ab5` | `aa109aa7bfd51fb7993b316391e1852d5335a280274e005255d10fe668c70abd` |

Each run verified `simulateTransaction == 1` for A, identical frozen bytes and SHA-256 before submission, and sanitized results were saved locally to `artifacts/PREP-FX02-FX03.json` (git-ignored).
