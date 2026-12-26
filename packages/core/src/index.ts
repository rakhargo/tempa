import { Networks } from "@stellar/stellar-sdk";

/** Checks the configured passphrase only. The runner must also verify the RPC network. */
export function isTestNetworkPassphrase(value: string): boolean {
  return value === Networks.STANDALONE || value === Networks.TESTNET;
}

export {
  parseScenario,
  parseRuntimeConfig,
  validateReferences,
  resolveScenario,
} from "./scenario/schema.js";
export type { ScenarioSpec, RuntimeConfig, PublicBindings, ResolvedScenario } from "./scenario/schema.js";
export { createQuickstartTransport } from "./stellar/quickstart-transport.js";
export { prepareScenarioBaseline } from "./runner/baseline.js";
export type { BaselineReport } from "./runner/baseline.js";
export {
  observed,
  unavailable,
  notApplicable,
  sourcedObserved,
  sourcedUnavailable,
  sourcedNotApplicable,
} from "./evidence/observation.js";
export type {
  Observation,
  Evidence,
  ObservationSource,
  SourcedObservation,
} from "./evidence/observation.js";
export {
  toExactBigInt,
  normalizeScVal,
  normalizeLedgerKey,
  normalizeLedgerEntry,
} from "./evidence/scval.js";
export type {
  TypedXdr,
  IntegerKind,
  NormalizedScVal,
  NormalizedContractEvent,
  NormalizedDurability,
  NormalizedLedgerKey,
  NormalizedLedgerEntry,
} from "./evidence/scval.js";
export {
  SUPPORTED_EVIDENCE_PROTOCOL_VERSION,
  normalizeSimulationEvidence,
  normalizeExecutionEvidence,
  normalizeAttemptEvidence,
  explainMissingEvidence,
} from "./evidence/normalize.js";
export type {
  EvidenceAdapterOptions,
  StateChangeKind,
  NormalizedStateChange,
  NormalizedSimulationEvidence,
  ExecutionOutcomeKind,
  NormalizedExecutionOutcome,
  NormalizedTransactionEvent,
  NormalizedExecutionBookkeeping,
  NormalizedExecutionDiagnostics,
  NormalizedExecutionEvidence,
  LedgerDistanceEvidence,
  MatchedStateChange,
  MissingEvidenceExplanation,
  NormalizedAttemptEvidence,
} from "./evidence/normalize.js";
export type {
  PreparedResourceEvidence,
  OperationResultEvidence,
  TransactionResultEvidence,
  DiagnosticErrorEvidence,
  ResourceAttributionKind,
  ResourceAttribution,
} from "./evidence/decode.js";
export { TempaError } from "./errors.js";
