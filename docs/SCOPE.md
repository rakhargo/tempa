# Product scope

Tempa tests whether a Soroban transaction still satisfies application rules when ledger state changes after simulation.

The following requirements describe target behavior. See [status](STATUS.md) for current capabilities.

## Core and CLI

- REQ-001 — Reusable TypeScript core package and CLI
- REQ-002 — Scenario definition
- REQ-003 — Transaction construction and simulation
- REQ-004 — Baseline evidence
- REQ-005 — Prepared transaction preservation
- REQ-006 — Controlled state change and orchestration
- REQ-007 — Execution and evidence collection
- REQ-008 — Quickstart and core testing

## Drift and assertions

- REQ-009 — Normalized evidence
- REQ-010 — Drift comparison
- REQ-011 — Supported drift classification
- REQ-012 — Outcome assertions
- REQ-013 — Return-value assertions
- REQ-014 — Event assertions
- REQ-015 — State-change assertions
- REQ-016 — Safety results and evidence

## Local Workbench

- REQ-017 — Local web-based interface
- REQ-018 — Configure/load supported scenarios
- REQ-019 — Baseline inspection
- REQ-020 — Controlled execution
- REQ-021 — Side-by-side evidence
- REQ-022 — Drift and assertion visualization
- REQ-023 — Shared engine invariant

## Scenarios and release

- REQ-024 — Concurrent state modification fixture
- REQ-025 — Success-to-success return drift fixture
- REQ-026 — Simulation-success to execution-failure fixture
- REQ-027 — TTL or resource-sensitive fixture
- REQ-028 — Minimum scenario coverage
- REQ-029 — Report formats
- REQ-030 — CI behavior
- REQ-031 — Quickstart reproducibility
- REQ-032 — Representative Stellar Testnet validation
- REQ-033 — Public package/CLI release
- REQ-034 — Setup and scenario-writing documentation
- REQ-035 — Workbench documentation
- REQ-036 — Demonstration and evidence index

## Limits

Use local Quickstart for repeatable tests and Testnet for representative checks.
Tempa excludes Mainnet, production monitoring, wallet management, fuzzing, automated audits and exact CPU or memory comparisons.
See the [acceptance criteria](PRD.md) for how to verify each feature.
