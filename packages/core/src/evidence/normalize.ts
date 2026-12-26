import { xdr } from "@stellar/stellar-sdk";
import {
  attributeFailure,
  extractPreparedResources,
  extractTransactionResult,
  summarizeDiagnosticEvents,
  type DiagnosticErrorEvidence,
  type PreparedResourceEvidence,
  type ResourceAttribution,
  type TransactionResultEvidence,
} from "./decode.js";
import {
  isRecord,
  readRawField,
  safeParseXdr,
  sourcedNotApplicable,
  sourcedObserved,
  sourcedUnavailable,
  type ObservationSource,
  type SourcedObservation,
} from "./observation.js";
import {
  ledgerKeyFromEntry,
  normalizeContractEvent,
  normalizeDiagnosticEvent,
  normalizeLedgerEntry,
  normalizeLedgerKey,
  normalizeScVal,
  type NormalizedContractEvent,
  type NormalizedLedgerEntry,
  type NormalizedLedgerKey,
  type NormalizedScVal,
  type TypedXdr,
} from "./scval.js";

export const SUPPORTED_EVIDENCE_PROTOCOL_VERSION = 30;

export interface EvidenceAdapterOptions {
  protocolVersion?: number;
}

export type StateChangeKind = "created" | "updated" | "deleted" | "restored" | "unchanged" | "unknown";

export interface NormalizedStateChange {
  kind: StateChangeKind;
  key: NormalizedLedgerKey;
  before: SourcedObservation<NormalizedLedgerEntry>;
  after: SourcedObservation<NormalizedLedgerEntry>;
  operationIndex?: number;
  stage?: "operation" | "txChangesBefore" | "txChangesAfter";
  source: ObservationSource;
}

export interface NormalizedSimulationEvidence {
  protocolVersion: number;
  outcome: SourcedObservation<"SUCCESS" | "FAILED">;
  errorMessage: SourcedObservation<string>;
  ledger: SourcedObservation<number>;
  returnValue: SourcedObservation<NormalizedScVal>;
  contractEvents: SourcedObservation<NormalizedContractEvent[]>;
  diagnosticEvents: SourcedObservation<NormalizedContractEvent[]>;
  stateChanges: SourcedObservation<NormalizedStateChange[]>;
  resources: SourcedObservation<PreparedResourceEvidence>;
  minResourceFee: SourcedObservation<string>;
}

export type ExecutionOutcomeKind =
  | "SUCCESS"
  | "FAILED"
  | "REJECTED"
  | "TIMEOUT"
  | "CANCELLED"
  | "NOT_SUBMITTED";

export interface NormalizedExecutionOutcome {
  kind: ExecutionOutcomeKind;
  included: boolean;
  detail?: string;
}

export interface NormalizedTransactionEvent {
  stage: string;
  event: NormalizedContractEvent;
  raw: TypedXdr;
}

export interface NormalizedExecutionBookkeeping {
  feeAndSequenceChanges: SourcedObservation<NormalizedStateChange[]>;
  ttlChanges: SourcedObservation<NormalizedStateChange[]>;
  transactionEvents: SourcedObservation<NormalizedTransactionEvent[]>;
}

export interface NormalizedExecutionDiagnostics {
  diagnosticEvents: SourcedObservation<NormalizedContractEvent[]>;
  coreMetrics: SourcedObservation<Record<string, string>>;
  errorEvents: SourcedObservation<DiagnosticErrorEvidence[]>;
  resourceAttribution: SourcedObservation<ResourceAttribution>;
  rpcContractEventsCount: SourcedObservation<number>;
}

export interface NormalizedExecutionEvidence {
  protocolVersion: number;
  outcome: SourcedObservation<NormalizedExecutionOutcome>;
  txHash: SourcedObservation<string>;
  ledger: SourcedObservation<number>;
  applicationOrder: SourcedObservation<number>;
  feeBump: SourcedObservation<boolean>;
  metadataVariant: SourcedObservation<string>;
  transactionResult: SourcedObservation<TransactionResultEvidence>;
  returnValue: SourcedObservation<NormalizedScVal>;
  contractEvents: SourcedObservation<NormalizedContractEvent[]>;
  otherOperationEvents: SourcedObservation<NormalizedContractEvent[]>;
  stateChanges: SourcedObservation<NormalizedStateChange[]>;
  bookkeeping: NormalizedExecutionBookkeeping;
  diagnostics: NormalizedExecutionDiagnostics;
}

export interface LedgerDistanceEvidence {
  simulationLedger: number;
  executionLedger: number;
  ledgers: string;
}

export interface MatchedStateChange {
  canonicalKey: string;
  key: NormalizedLedgerKey;
  simulation: NormalizedStateChange | null;
  execution: NormalizedStateChange | null;
}

export interface MissingEvidenceExplanation {
  path: string;
  status: "unavailable" | "not_applicable";
  reason: string;
  source: ObservationSource;
}

export interface NormalizedAttemptEvidence {
  protocolVersion: number;
  simulation: NormalizedSimulationEvidence;
  execution: NormalizedExecutionEvidence;
  ledgerDistance: SourcedObservation<LedgerDistanceEvidence>;
  matchedStateChanges: SourcedObservation<MatchedStateChange[]>;
  missingFields: MissingEvidenceExplanation[];
}

function unsupportedVersionSim(version: number): NormalizedSimulationEvidence {
  const reason = `Unsupported protocol version ${version} (expected ${SUPPORTED_EVIDENCE_PROTOCOL_VERSION})`;
  const msg = sourcedUnavailable<never>(reason, "input");
  return {
    protocolVersion: version,
    outcome: msg,
    errorMessage: msg,
    ledger: msg,
    returnValue: msg,
    contractEvents: msg,
    diagnosticEvents: msg,
    stateChanges: msg,
    resources: msg,
    minResourceFee: msg,
  };
}

function normalizeSimulationStateEntry(
  item: Record<string, unknown>,
  field: "before" | "after",
  source: ObservationSource,
): SourcedObservation<NormalizedLedgerEntry> {
  const presence = readRawField(item, field, source);
  if (!presence.present) {
    return Object.hasOwn(item, field) && item[field] === null
      ? sourcedNotApplicable(`${field} was null`, source)
      : presence.absent;
  }
  if (presence.value === null) {
    return sourcedNotApplicable(`${field} was null`, source);
  }
  const parsed = safeParseXdr(`${field} LedgerEntry`, presence.value, (encoded) =>
    xdr.LedgerEntry.fromXdr(encoded, "base64"),
  );
  if (!parsed.ok) return sourcedUnavailable(parsed.reason, source);
  return sourcedObserved(normalizeLedgerEntry(parsed.value), source);
}

function mapSimulationChangeKind(rawType: unknown): StateChangeKind {
  switch (rawType) {
    case "created":
      return "created";
    case "updated":
      return "updated";
    case "deleted":
      return "deleted";
    default:
      return "unknown";
  }
}

/** Normalize raw Soroban simulateTransaction RPC JSON using protocol-30 rules. */
export function normalizeSimulationEvidence(
  raw: unknown,
  options?: EvidenceAdapterOptions,
): NormalizedSimulationEvidence {
  const protocolVersion = options?.protocolVersion ?? SUPPORTED_EVIDENCE_PROTOCOL_VERSION;
  if (protocolVersion !== SUPPORTED_EVIDENCE_PROTOCOL_VERSION) {
    return unsupportedVersionSim(protocolVersion);
  }
  const src: ObservationSource = "rpc:simulateTransaction";
  if (!isRecord(raw)) {
    const invalid = sourcedUnavailable<never>("Expected a simulation response object", src);
    return {
      protocolVersion,
      outcome: invalid,
      errorMessage: invalid,
      ledger: invalid,
      returnValue: invalid,
      contractEvents: invalid,
      diagnosticEvents: invalid,
      stateChanges: invalid,
      resources: invalid,
      minResourceFee: invalid,
    };
  }

  let outcome: SourcedObservation<"SUCCESS" | "FAILED">;
  let errorMessage: SourcedObservation<string>;
  if (Object.hasOwn(raw, "error") && raw.error !== undefined) {
    if (typeof raw.error === "string") {
      outcome = sourcedObserved("FAILED", src);
      errorMessage = sourcedObserved(raw.error, src);
    } else {
      outcome = sourcedUnavailable("Simulation error field has invalid type", src);
      errorMessage = sourcedUnavailable("Simulation error field has invalid type", src);
    }
  } else if (Object.hasOwn(raw, "results") && raw.results !== undefined) {
    outcome = Array.isArray(raw.results)
      ? sourcedObserved("SUCCESS", src)
      : sourcedUnavailable("Simulation results field is not an array", src);
    errorMessage = sourcedNotApplicable("simulation succeeded", src);
  } else {
    outcome = sourcedUnavailable("Simulation omitted both results and error", src);
    errorMessage = sourcedUnavailable("Simulation error status unknown", src);
  }

  const simFailed = outcome.status === "observed" && outcome.value === "FAILED";

  let ledger: SourcedObservation<number>;
  const rawLedger = readRawField(raw, "latestLedger", src);
  if (!rawLedger.present) {
    ledger = rawLedger.absent;
  } else if (Number.isSafeInteger(rawLedger.value) && (rawLedger.value as number) >= 1) {
    ledger = sourcedObserved(rawLedger.value as number, src);
  } else {
    ledger = sourcedUnavailable("latestLedger is not a positive safe integer", src);
  }

  let returnValue: SourcedObservation<NormalizedScVal>;
  if (simFailed) {
    returnValue = sourcedNotApplicable("simulation failed", src);
  } else {
    const rawResults = readRawField(raw, "results", src);
    if (!rawResults.present) {
      returnValue = rawResults.absent;
    } else if (!Array.isArray(rawResults.value) || rawResults.value.length === 0) {
      returnValue = sourcedUnavailable("Simulation results contained no items", src);
    } else {
      const first = rawResults.value[0];
      if (!isRecord(first) || !Object.hasOwn(first, "xdr")) {
        returnValue = sourcedUnavailable("Simulation result omitted xdr", src);
      } else {
        const parsedVal = safeParseXdr("simulation result ScVal", first.xdr, (encoded) =>
          xdr.ScVal.fromXdr(encoded, "base64"),
        );
        returnValue = parsedVal.ok
          ? sourcedObserved(normalizeScVal(parsedVal.value), src)
          : sourcedUnavailable(parsedVal.reason, src);
      }
    }
  }

  let diagnosticEvents: SourcedObservation<NormalizedContractEvent[]>;
  let contractEvents: SourcedObservation<NormalizedContractEvent[]>;
  const rawEvents = readRawField(raw, "events", src);
  if (!rawEvents.present) {
    diagnosticEvents = rawEvents.absent;
    contractEvents = simFailed ? sourcedNotApplicable("simulation failed", src) : rawEvents.absent;
  } else if (!Array.isArray(rawEvents.value)) {
    const invalidEvents = sourcedUnavailable<never>("Simulation events field is not an array", src);
    diagnosticEvents = invalidEvents;
    contractEvents = simFailed ? sourcedNotApplicable("simulation failed", src) : invalidEvents;
  } else {
    const parsedEvents: NormalizedContractEvent[] = [];
    let malformedReason: string | null = null;
    for (let i = 0; i < rawEvents.value.length; i++) {
      const decoded = safeParseXdr(`simulation events[${i}]`, rawEvents.value[i], (encoded) =>
        xdr.DiagnosticEvent.fromXdr(encoded, "base64"),
      );
      if (!decoded.ok) {
        malformedReason = decoded.reason;
        break;
      }
      parsedEvents.push(normalizeDiagnosticEvent(decoded.value, src));
    }
    if (malformedReason !== null) {
      diagnosticEvents = sourcedUnavailable(malformedReason, src);
      contractEvents = simFailed
        ? sourcedNotApplicable("simulation failed", src)
        : sourcedUnavailable(malformedReason, src);
    } else {
      diagnosticEvents = sourcedObserved(parsedEvents, src);
      contractEvents = simFailed
        ? sourcedNotApplicable("simulation failed; no committed contract events", src)
        : sourcedObserved(
            parsedEvents.filter((event) => event.kind === "contract" && event.inSuccessfulContractCall),
            src,
          );
    }
  }

  let stateChanges: SourcedObservation<NormalizedStateChange[]>;
  const rawChanges = readRawField(raw, "stateChanges", src);
  if (!rawChanges.present) {
    stateChanges = simFailed ? sourcedNotApplicable("simulation failed", src) : rawChanges.absent;
  } else if (!Array.isArray(rawChanges.value)) {
    stateChanges = sourcedUnavailable("Simulation stateChanges field is not an array", src);
  } else {
    const normalizedChanges: NormalizedStateChange[] = [];
    let malformedChangeReason: string | null = null;
    for (let i = 0; i < rawChanges.value.length; i++) {
      const item = rawChanges.value[i];
      if (!isRecord(item)) {
        malformedChangeReason = `Simulation stateChanges[${i}] is not an object`;
        break;
      }
      const parsedKey = safeParseXdr(`simulation stateChanges[${i}].key`, item.key, (encoded) =>
        xdr.LedgerKey.fromXdr(encoded, "base64"),
      );
      if (!parsedKey.ok) {
        malformedChangeReason = parsedKey.reason;
        break;
      }
      normalizedChanges.push({
        kind: mapSimulationChangeKind(item.type),
        key: normalizeLedgerKey(parsedKey.value),
        before: normalizeSimulationStateEntry(item, "before", src),
        after: normalizeSimulationStateEntry(item, "after", src),
        source: src,
      });
    }
    stateChanges =
      malformedChangeReason !== null
        ? sourcedUnavailable(malformedChangeReason, src)
        : sourcedObserved(normalizedChanges, src);
  }

  let resources: SourcedObservation<PreparedResourceEvidence>;
  const rawTxData = readRawField(raw, "transactionData", src);
  if (!rawTxData.present) {
    resources = simFailed ? sourcedNotApplicable("simulation failed", src) : rawTxData.absent;
  } else {
    const parsedData = safeParseXdr("transactionData", rawTxData.value, (encoded) =>
      xdr.SorobanTransactionData.fromXDR(encoded, "base64"),
    );
    resources = parsedData.ok
      ? sourcedObserved(extractPreparedResources(parsedData.value), "xdr:SorobanTransactionData")
      : sourcedUnavailable(parsedData.reason, "xdr:SorobanTransactionData");
  }

  let minResourceFee: SourcedObservation<string>;
  const rawFee = readRawField(raw, "minResourceFee", src);
  if (!rawFee.present) {
    minResourceFee = simFailed ? sourcedNotApplicable("simulation failed", src) : rawFee.absent;
  } else if (typeof rawFee.value === "string" && /^\d+$/.test(rawFee.value)) {
    minResourceFee = sourcedObserved(rawFee.value, src);
  } else {
    minResourceFee = sourcedUnavailable("minResourceFee is not an unsigned decimal integer string", src);
  }

  return {
    protocolVersion,
    outcome,
    errorMessage,
    ledger,
    returnValue,
    contractEvents,
    diagnosticEvents,
    stateChanges,
    resources,
    minResourceFee,
  };
}

interface PendingLedgerChange {
  order: number;
  key: NormalizedLedgerKey;
  before?: NormalizedLedgerEntry;
  after?: NormalizedLedgerEntry;
  kind?: StateChangeKind;
}

function pairLedgerEntryChanges(
  changes: readonly xdr.LedgerEntryChange[],
  source: ObservationSource,
  stage: "operation" | "txChangesBefore" | "txChangesAfter",
  operationIndex?: number,
): NormalizedStateChange[] {
  const byKey = new Map<string, PendingLedgerChange>();
  const finalized: NormalizedStateChange[] = [];
  let seq = 0;

  const keyForEntry = (entry: xdr.LedgerEntry): NormalizedLedgerKey | null => {
    const lk = ledgerKeyFromEntry(entry);
    return lk ? normalizeLedgerKey(lk) : null;
  };

  for (const change of changes) {
    if (change.type === "ledgerEntryState") {
      const normalized = normalizeLedgerEntry(change.value);
      const nKey = keyForEntry(change.value);
      if (!nKey) continue;
      const existing = byKey.get(nKey.canonicalKey);
      if (existing && existing.kind !== undefined) {
        finalized.push(buildChange(existing, source, stage, operationIndex));
        byKey.delete(nKey.canonicalKey);
      }
      byKey.set(nKey.canonicalKey, {
        order: seq++,
        key: nKey,
        before: normalized,
      });
    } else if (change.type === "ledgerEntryUpdated") {
      const normalized = normalizeLedgerEntry(change.value);
      const nKey = keyForEntry(change.value);
      if (!nKey) continue;
      const pending = byKey.get(nKey.canonicalKey);
      if (pending && pending.kind === undefined) {
        pending.after = normalized;
        pending.kind = "updated";
      } else {
        if (pending) finalized.push(buildChange(pending, source, stage, operationIndex));
        byKey.set(nKey.canonicalKey, {
          order: seq++,
          key: nKey,
          after: normalized,
          kind: "updated",
        });
      }
    } else if (change.type === "ledgerEntryCreated") {
      const normalized = normalizeLedgerEntry(change.value);
      const nKey = keyForEntry(change.value);
      if (!nKey) continue;
      const prev = byKey.get(nKey.canonicalKey);
      if (prev) finalized.push(buildChange(prev, source, stage, operationIndex));
      byKey.set(nKey.canonicalKey, {
        order: seq++,
        key: nKey,
        after: normalized,
        kind: "created",
      });
    } else if (change.type === "ledgerEntryRestored") {
      const normalized = normalizeLedgerEntry(change.value);
      const nKey = keyForEntry(change.value);
      if (!nKey) continue;
      const prev = byKey.get(nKey.canonicalKey);
      if (prev) finalized.push(buildChange(prev, source, stage, operationIndex));
      byKey.set(nKey.canonicalKey, {
        order: seq++,
        key: nKey,
        after: normalized,
        kind: "restored",
      });
    } else if (change.type === "ledgerEntryRemoved") {
      const nKey = normalizeLedgerKey(change.value);
      const pending = byKey.get(nKey.canonicalKey);
      if (pending && pending.kind === undefined) {
        pending.kind = "deleted";
      } else {
        if (pending) finalized.push(buildChange(pending, source, stage, operationIndex));
        byKey.set(nKey.canonicalKey, {
          order: seq++,
          key: nKey,
          kind: "deleted",
        });
      }
    }
  }

  const remaining = [...byKey.values()].sort((a, b) => a.order - b.order);
  for (const item of remaining) {
    finalized.push(buildChange(item, source, stage, operationIndex));
  }
  return finalized;
}

function buildChange(
  item: PendingLedgerChange,
  source: ObservationSource,
  stage: "operation" | "txChangesBefore" | "txChangesAfter",
  operationIndex?: number,
): NormalizedStateChange {
  const kind: StateChangeKind = item.kind ?? (item.before ? "unchanged" : "unknown");
  let before: SourcedObservation<NormalizedLedgerEntry>;
  if (item.before) {
    before = sourcedObserved(item.before, source);
  } else if (kind === "created") {
    before = sourcedNotApplicable("entry did not exist prior to creation", source);
  } else {
    before = sourcedUnavailable("prior ledgerEntryState was not supplied", source);
  }

  let after: SourcedObservation<NormalizedLedgerEntry>;
  if (item.after) {
    after = sourcedObserved(item.after, source);
  } else if (kind === "deleted") {
    after = sourcedNotApplicable("entry was removed", source);
  } else {
    after = sourcedUnavailable("post-change ledger entry was not supplied", source);
  }

  return {
    kind,
    key: item.key,
    before,
    after,
    stage,
    ...(operationIndex !== undefined ? { operationIndex } : {}),
    source,
  };
}

function emptyExecutionWithReason(
  protocolVersion: number,
  outcome: SourcedObservation<NormalizedExecutionOutcome>,
  reason: string,
  statusKind: "unavailable" | "not_applicable",
  source: ObservationSource,
  overrides: Partial<NormalizedExecutionEvidence> = {},
): NormalizedExecutionEvidence {
  const mk = <T>() =>
    statusKind === "unavailable"
      ? sourcedUnavailable<T>(reason, source)
      : sourcedNotApplicable<T>(reason, source);
  return {
    protocolVersion,
    outcome,
    txHash: mk(),
    ledger: mk(),
    applicationOrder: mk(),
    feeBump: mk(),
    metadataVariant: mk(),
    transactionResult: mk(),
    returnValue: mk(),
    contractEvents: mk(),
    otherOperationEvents: mk(),
    stateChanges: mk(),
    bookkeeping: {
      feeAndSequenceChanges: mk(),
      ttlChanges: mk(),
      transactionEvents: mk(),
    },
    diagnostics: {
      diagnosticEvents: mk(),
      coreMetrics: mk(),
      errorEvents: mk(),
      resourceAttribution: mk(),
      rpcContractEventsCount: mk(),
    },
    ...overrides,
  };
}

function decodeDiagnosticEventsArray(
  rawList: unknown,
  source: ObservationSource,
): {
  events: SourcedObservation<NormalizedContractEvent[]>;
  coreMetrics: SourcedObservation<Record<string, string>>;
  errorEvents: SourcedObservation<DiagnosticErrorEvidence[]>;
} {
  if (!Array.isArray(rawList)) {
    const bad = sourcedUnavailable<never>("diagnosticEventsXdr is not an array", source);
    return { events: bad, coreMetrics: bad, errorEvents: bad };
  }
  const parsed: xdr.DiagnosticEvent[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = safeParseXdr(`diagnosticEventsXdr[${i}]`, rawList[i], (encoded) =>
      xdr.DiagnosticEvent.fromXdr(encoded, "base64"),
    );
    if (!item.ok) {
      const errObs = sourcedUnavailable<never>(item.reason, source);
      return { events: errObs, coreMetrics: errObs, errorEvents: errObs };
    }
    parsed.push(item.value);
  }
  const summary = summarizeDiagnosticEvents(parsed);
  return {
    events: sourcedObserved(
      parsed.map((de) => normalizeDiagnosticEvent(de, source)),
      source,
    ),
    coreMetrics: sourcedObserved(summary.coreMetrics, source),
    errorEvents: sourcedObserved(summary.errorEvents, source),
  };
}

function readOptionalPositiveInt(
  object: Record<string, unknown>,
  key: string,
  source: ObservationSource,
): SourcedObservation<number> {
  const raw = readRawField(object, key, source);
  if (!raw.present) return raw.absent;
  if (Number.isSafeInteger(raw.value) && (raw.value as number) >= 1) {
    return sourcedObserved(raw.value as number, source);
  }
  return sourcedUnavailable(`${key} is not a positive safe integer`, source);
}

function readTxHash(
  object: Record<string, unknown>,
  source: ObservationSource,
  missingStatus: "unavailable" | "not_applicable",
  missingDetail: string,
): SourcedObservation<string> {
  const key = Object.hasOwn(object, "txHash") ? "txHash" : Object.hasOwn(object, "hash") ? "hash" : null;
  if (key === null) {
    return missingStatus === "not_applicable"
      ? sourcedNotApplicable(missingDetail, source)
      : sourcedUnavailable("txHash was not supplied", source);
  }
  const val = object[key];
  if (typeof val === "string" && val.length > 0) {
    return sourcedObserved(val, source);
  }
  return sourcedUnavailable(`${key} is not a non-empty string`, source);
}

function countRpcContractEvents(raw: Record<string, unknown>): SourcedObservation<number> {
  const rpcSrc: ObservationSource = "rpc:getTransaction";
  const eventsObj = readRawField(raw, "events", rpcSrc);
  if (!eventsObj.present) return eventsObj.absent;
  if (!isRecord(eventsObj.value)) {
    return sourcedUnavailable("RPC events field is not an object", rpcSrc);
  }
  const contractEvents = readRawField(eventsObj.value, "contractEventsXdr", rpcSrc);
  if (!contractEvents.present) return contractEvents.absent;
  if (!Array.isArray(contractEvents.value)) {
    return sourcedUnavailable("RPC events.contractEventsXdr is not an array", rpcSrc);
  }
  let count = 0;
  for (const opEvents of contractEvents.value) {
    if (!Array.isArray(opEvents)) {
      return sourcedUnavailable("RPC events.contractEventsXdr contains non-array entry", rpcSrc);
    }
    count += opEvents.length;
  }
  return sourcedObserved(count, rpcSrc);
}

interface ExtractedMetadataFields {
  metadataVariant: SourcedObservation<string>;
  returnValue: SourcedObservation<NormalizedScVal>;
  contractEvents: SourcedObservation<NormalizedContractEvent[]>;
  otherOperationEvents: SourcedObservation<NormalizedContractEvent[]>;
  stateChanges: SourcedObservation<NormalizedStateChange[]>;
  feeAndSequenceChanges: SourcedObservation<NormalizedStateChange[]>;
  ttlChanges: SourcedObservation<NormalizedStateChange[]>;
  transactionEvents: SourcedObservation<NormalizedTransactionEvent[]>;
  diagnosticEvents: SourcedObservation<NormalizedContractEvent[]>;
  coreMetrics: SourcedObservation<Record<string, string>>;
  errorEvents: SourcedObservation<DiagnosticErrorEvidence[]>;
}

function extractTransactionMetadata(
  statusVal: "SUCCESS" | "FAILED",
  rawMetaField: ReturnType<typeof readRawField>,
  rpcSrc: ObservationSource,
): ExtractedMetadataFields {
  const buildUnavailable = (
    metadataVariant: SourcedObservation<string>,
    reason: string,
    source: ObservationSource,
  ): ExtractedMetadataFields => ({
    metadataVariant,
    returnValue:
      statusVal === "FAILED"
        ? sourcedNotApplicable("transaction failed", rpcSrc)
        : sourcedUnavailable(reason, source),
    contractEvents: sourcedUnavailable(reason, source),
    otherOperationEvents: sourcedUnavailable(reason, source),
    stateChanges: sourcedUnavailable(reason, source),
    feeAndSequenceChanges: sourcedUnavailable(reason, source),
    ttlChanges: sourcedUnavailable(reason, source),
    transactionEvents: sourcedUnavailable(reason, source),
    diagnosticEvents: sourcedUnavailable(reason, source),
    coreMetrics: sourcedUnavailable(reason, source),
    errorEvents: sourcedUnavailable(reason, source),
  });

  if (!rawMetaField.present) {
    return buildUnavailable(rawMetaField.absent, "resultMetaXdr was not supplied", rpcSrc);
  }

  const parsedMeta = safeParseXdr("resultMetaXdr", rawMetaField.value, (encoded) =>
    xdr.TransactionMeta.fromXdr(encoded, "base64"),
  );
  if (!parsedMeta.ok) {
    return buildUnavailable(
      sourcedUnavailable(parsedMeta.reason, "xdr:TransactionMeta"),
      parsedMeta.reason,
      "xdr:TransactionMeta",
    );
  }

  const metadata = parsedMeta.value;
  if (metadata.type !== "v4") {
    return buildUnavailable(
      sourcedObserved(metadata.type, "xdr:TransactionMeta"),
      `Unsupported TransactionMeta variant ${metadata.type} (expected v4)`,
      "xdr:TransactionMeta",
    );
  }

  const v4Src: ObservationSource = "xdr:TransactionMeta:v4";
  const meta = metadata.value;
  const returnValue: SourcedObservation<NormalizedScVal> =
    statusVal === "FAILED"
      ? sourcedNotApplicable("transaction failed", rpcSrc)
      : meta.sorobanMeta?.returnValue
        ? sourcedObserved(normalizeScVal(meta.sorobanMeta.returnValue), v4Src)
        : sourcedUnavailable("Soroban return was not supplied", v4Src);

  const committedContractEvents: NormalizedContractEvent[] = [];
  const nonContractOpEvents: NormalizedContractEvent[] = [];
  const contractStateChanges: NormalizedStateChange[] = [];
  const feeSeqChanges: NormalizedStateChange[] = [];
  const ttlList: NormalizedStateChange[] = [];

  const routeChange = (change: NormalizedStateChange) => {
    if (change.key.entryType === "contractData" || change.key.entryType === "contractCode") {
      contractStateChanges.push(change);
    } else if (change.key.entryType === "ttl") {
      ttlList.push(change);
    } else {
      feeSeqChanges.push(change);
    }
  };

  for (const change of pairLedgerEntryChanges(meta.txChangesBefore, v4Src, "txChangesBefore")) {
    routeChange(change);
  }
  meta.operations.forEach((op, opIndex) => {
    for (const event of op.events) {
      const normalizedEvent = normalizeContractEvent(event, true, v4Src);
      if (normalizedEvent.kind === "contract") {
        committedContractEvents.push(normalizedEvent);
      } else {
        nonContractOpEvents.push(normalizedEvent);
      }
    }
    for (const change of pairLedgerEntryChanges(op.changes, v4Src, "operation", opIndex)) {
      routeChange(change);
    }
  });
  for (const change of pairLedgerEntryChanges(meta.txChangesAfter, v4Src, "txChangesAfter")) {
    routeChange(change);
  }

  const summary = summarizeDiagnosticEvents(meta.diagnosticEvents);
  return {
    metadataVariant: sourcedObserved("v4", v4Src),
    returnValue,
    contractEvents: sourcedObserved(committedContractEvents, v4Src),
    otherOperationEvents: sourcedObserved(nonContractOpEvents, v4Src),
    stateChanges: sourcedObserved(contractStateChanges, v4Src),
    feeAndSequenceChanges: sourcedObserved(feeSeqChanges, v4Src),
    ttlChanges: sourcedObserved(ttlList, v4Src),
    transactionEvents: sourcedObserved(
      meta.events.map((txEvent) => ({
        stage: txEvent.stage.name,
        event: normalizeContractEvent(txEvent.event, true, v4Src),
        raw: { type: txEvent.stage.name, xdr: txEvent.toXDR("base64") },
      })),
      v4Src,
    ),
    diagnosticEvents: sourcedObserved(
      meta.diagnosticEvents.map((de) => normalizeDiagnosticEvent(de, v4Src)),
      v4Src,
    ),
    coreMetrics: sourcedObserved(summary.coreMetrics, v4Src),
    errorEvents: sourcedObserved(summary.errorEvents, v4Src),
  };
}

/** Normalize an execution outcome, raw RPC getTransaction response, or non-included state. */
export function normalizeExecutionEvidence(
  raw: unknown,
  options?: EvidenceAdapterOptions,
): NormalizedExecutionEvidence {
  const protocolVersion = options?.protocolVersion ?? SUPPORTED_EVIDENCE_PROTOCOL_VERSION;
  if (protocolVersion !== SUPPORTED_EVIDENCE_PROTOCOL_VERSION) {
    const reason = `Unsupported protocol version ${protocolVersion} (expected ${SUPPORTED_EVIDENCE_PROTOCOL_VERSION})`;
    return emptyExecutionWithReason(
      protocolVersion,
      sourcedUnavailable(reason, "input"),
      reason,
      "unavailable",
      "input",
    );
  }

  if (raw === null || raw === undefined) {
    const reason = "Transaction was stopped before submission";
    return emptyExecutionWithReason(
      protocolVersion,
      sourcedObserved({ kind: "NOT_SUBMITTED", included: false, detail: reason }, "input"),
      reason,
      "not_applicable",
      "input",
    );
  }

  const rpcSrc: ObservationSource = "rpc:getTransaction";
  if (!isRecord(raw)) {
    const reason = "Expected an execution capture object";
    return emptyExecutionWithReason(
      protocolVersion,
      sourcedUnavailable(reason, "input"),
      reason,
      "unavailable",
      "input",
    );
  }

  const statusVal = raw.status;
  if (
    statusVal === "REJECTED" ||
    statusVal === "TIMEOUT" ||
    statusVal === "CANCELLED" ||
    statusVal === "NOT_SUBMITTED"
  ) {
    const detail =
      typeof raw.reason === "string" && raw.reason.length > 0
        ? raw.reason
        : `execution ${statusVal.toLowerCase()}`;
    const outcomeSource: ObservationSource = statusVal === "REJECTED" ? "rpc:sendTransaction" : "input";
    const txHash = readTxHash(
      raw,
      outcomeSource,
      statusVal === "NOT_SUBMITTED" ? "not_applicable" : "unavailable",
      detail,
    );

    let transactionResult: SourcedObservation<TransactionResultEvidence> = sourcedNotApplicable(
      detail,
      outcomeSource,
    );
    if (statusVal === "REJECTED" && Object.hasOwn(raw, "errorResultXdr") && raw.errorResultXdr !== undefined) {
      const errTr = safeParseXdr("errorResultXdr", raw.errorResultXdr, (encoded) =>
        xdr.TransactionResult.fromXDR(encoded, "base64"),
      );
      transactionResult = errTr.ok
        ? sourcedObserved(extractTransactionResult(errTr.value), "xdr:TransactionResult")
        : sourcedUnavailable(errTr.reason, "xdr:TransactionResult");
    }

    let diagEvents: SourcedObservation<NormalizedContractEvent[]> = sourcedNotApplicable(
      detail,
      outcomeSource,
    );
    let coreMetrics: SourcedObservation<Record<string, string>> = sourcedNotApplicable(
      detail,
      outcomeSource,
    );
    let errorEvents: SourcedObservation<DiagnosticErrorEvidence[]> = sourcedNotApplicable(
      detail,
      outcomeSource,
    );
    if (
      statusVal === "REJECTED" &&
      Object.hasOwn(raw, "diagnosticEventsXdr") &&
      raw.diagnosticEventsXdr !== undefined
    ) {
      const decodedDiag = decodeDiagnosticEventsArray(raw.diagnosticEventsXdr, "rpc:sendTransaction");
      diagEvents = decodedDiag.events;
      coreMetrics = decodedDiag.coreMetrics;
      errorEvents = decodedDiag.errorEvents;
    }

    return emptyExecutionWithReason(
      protocolVersion,
      sourcedObserved({ kind: statusVal, included: false, detail }, outcomeSource),
      detail,
      "not_applicable",
      outcomeSource,
      {
        txHash,
        transactionResult,
        diagnostics: {
          diagnosticEvents: diagEvents,
          coreMetrics,
          errorEvents,
          resourceAttribution: sourcedNotApplicable(detail, outcomeSource),
          rpcContractEventsCount: sourcedNotApplicable(detail, outcomeSource),
        },
      },
    );
  }

  if (statusVal !== "SUCCESS" && statusVal !== "FAILED") {
    const reason =
      typeof statusVal === "string"
        ? `Unsupported or non-included execution status: ${statusVal}`
        : "Execution status was not supplied";
    return emptyExecutionWithReason(
      protocolVersion,
      sourcedUnavailable(reason, rpcSrc),
      reason,
      "unavailable",
      rpcSrc,
    );
  }

  const outcome = sourcedObserved<NormalizedExecutionOutcome>({ kind: statusVal, included: true }, rpcSrc);
  const txHash = readTxHash(raw, rpcSrc, "unavailable", "txHash was not supplied");
  const ledger = readOptionalPositiveInt(raw, "ledger", rpcSrc);
  const applicationOrder = readOptionalPositiveInt(raw, "applicationOrder", rpcSrc);
  const feeBumpRaw = readRawField(raw, "feeBump", rpcSrc);
  const feeBump: SourcedObservation<boolean> = !feeBumpRaw.present
    ? feeBumpRaw.absent
    : typeof feeBumpRaw.value === "boolean"
      ? sourcedObserved(feeBumpRaw.value, rpcSrc)
      : sourcedUnavailable("feeBump is not a boolean", rpcSrc);

  const rpcContractEventsCount = countRpcContractEvents(raw);

  const rawResultXdr = readRawField(raw, "resultXdr", rpcSrc);
  let transactionResult: SourcedObservation<TransactionResultEvidence>;
  if (!rawResultXdr.present) {
    transactionResult = rawResultXdr.absent;
  } else {
    const parsedTr = safeParseXdr("resultXdr", rawResultXdr.value, (encoded) =>
      xdr.TransactionResult.fromXDR(encoded, "base64"),
    );
    transactionResult = parsedTr.ok
      ? sourcedObserved(extractTransactionResult(parsedTr.value), "xdr:TransactionResult")
      : sourcedUnavailable(parsedTr.reason, "xdr:TransactionResult");
  }

  const extracted = extractTransactionMetadata(
    statusVal,
    readRawField(raw, "resultMetaXdr", rpcSrc),
    rpcSrc,
  );
  let diagnosticEvents = extracted.diagnosticEvents;
  let coreMetrics = extracted.coreMetrics;
  let errorEvents = extracted.errorEvents;

  if (
    diagnosticEvents.status === "unavailable" &&
    Object.hasOwn(raw, "diagnosticEventsXdr") &&
    raw.diagnosticEventsXdr !== undefined
  ) {
    const rpcDiag = decodeDiagnosticEventsArray(raw.diagnosticEventsXdr, rpcSrc);
    if (rpcDiag.events.status === "observed") {
      diagnosticEvents = rpcDiag.events;
      coreMetrics = rpcDiag.coreMetrics;
      errorEvents = rpcDiag.errorEvents;
    }
  }

  let resourceAttribution: SourcedObservation<ResourceAttribution>;
  if (statusVal === "SUCCESS") {
    resourceAttribution = sourcedNotApplicable("transaction succeeded", rpcSrc);
  } else if (transactionResult.status !== "observed") {
    resourceAttribution = sourcedUnavailable(transactionResult.reason, transactionResult.source);
  } else {
    const inner = attributeFailure(transactionResult.value, errorEvents);
    const attrSource: ObservationSource =
      errorEvents.status === "observed" ? errorEvents.source : transactionResult.source;
    resourceAttribution =
      inner.status === "observed"
        ? sourcedObserved(inner.value, attrSource)
        : inner.status === "not_applicable"
          ? sourcedNotApplicable(inner.reason, attrSource)
          : sourcedUnavailable(inner.reason, attrSource);
  }

  return {
    protocolVersion,
    outcome,
    txHash,
    ledger,
    applicationOrder,
    feeBump,
    metadataVariant: extracted.metadataVariant,
    transactionResult,
    returnValue: extracted.returnValue,
    contractEvents: extracted.contractEvents,
    otherOperationEvents: extracted.otherOperationEvents,
    stateChanges: extracted.stateChanges,
    bookkeeping: {
      feeAndSequenceChanges: extracted.feeAndSequenceChanges,
      ttlChanges: extracted.ttlChanges,
      transactionEvents: extracted.transactionEvents,
    },
    diagnostics: {
      diagnosticEvents,
      coreMetrics,
      errorEvents,
      resourceAttribution,
      rpcContractEventsCount,
    },
  };
}

/** Pair simulation and execution evidence, derive ledger distance, key matches, and missing-field explanations. */
export function normalizeAttemptEvidence(
  input: { simulation: unknown; execution?: unknown },
  options?: EvidenceAdapterOptions,
): NormalizedAttemptEvidence {
  const protocolVersion = options?.protocolVersion ?? SUPPORTED_EVIDENCE_PROTOCOL_VERSION;
  const simulation = normalizeSimulationEvidence(input.simulation, options);
  const execution = normalizeExecutionEvidence(input.execution, options);

  let ledgerDistance: SourcedObservation<LedgerDistanceEvidence>;
  if (execution.outcome.status === "observed" && !execution.outcome.value.included) {
    ledgerDistance = sourcedNotApplicable(
      execution.outcome.value.detail ?? `execution ${execution.outcome.value.kind.toLowerCase()}`,
      "derived",
    );
  } else if (simulation.ledger.status !== "observed") {
    ledgerDistance = sourcedUnavailable(
      `Simulation ledger unavailable: ${simulation.ledger.reason}`,
      "derived",
    );
  } else if (execution.ledger.status !== "observed") {
    ledgerDistance = sourcedUnavailable(
      `Execution ledger unavailable: ${execution.ledger.reason}`,
      "derived",
    );
  } else {
    const delta = BigInt(execution.ledger.value) - BigInt(simulation.ledger.value);
    ledgerDistance = sourcedObserved(
      {
        simulationLedger: simulation.ledger.value,
        executionLedger: execution.ledger.value,
        ledgers: delta.toString(),
      },
      "derived",
    );
  }

  let matchedStateChanges: SourcedObservation<MatchedStateChange[]>;
  if (execution.outcome.status === "observed" && !execution.outcome.value.included) {
    matchedStateChanges = sourcedNotApplicable(
      execution.outcome.value.detail ?? `execution ${execution.outcome.value.kind.toLowerCase()}`,
      "derived",
    );
  } else if (simulation.stateChanges.status !== "observed") {
    matchedStateChanges = sourcedUnavailable(
      `Simulation stateChanges unavailable: ${simulation.stateChanges.reason}`,
      "derived",
    );
  } else if (execution.stateChanges.status !== "observed") {
    matchedStateChanges = sourcedUnavailable(
      `Execution stateChanges unavailable: ${execution.stateChanges.reason}`,
      "derived",
    );
  } else {
    const matches = new Map<string, MatchedStateChange>();
    for (const simChange of simulation.stateChanges.value) {
      matches.set(simChange.key.canonicalKey, {
        canonicalKey: simChange.key.canonicalKey,
        key: simChange.key,
        simulation: simChange,
        execution: null,
      });
    }
    for (const execChange of execution.stateChanges.value) {
      const existing = matches.get(execChange.key.canonicalKey);
      if (existing) {
        existing.execution = execChange;
      } else {
        matches.set(execChange.key.canonicalKey, {
          canonicalKey: execChange.key.canonicalKey,
          key: execChange.key,
          simulation: null,
          execution: execChange,
        });
      }
    }
    matchedStateChanges = sourcedObserved([...matches.values()], "derived");
  }

  const base: Omit<NormalizedAttemptEvidence, "missingFields"> = {
    protocolVersion,
    simulation,
    execution,
    ledgerDistance,
    matchedStateChanges,
  };
  return {
    ...base,
    missingFields: explainMissingEvidence(base),
  };
}

/** Collect explicit explanations for every unavailable or inapplicable observation in a normalized record. */
export function explainMissingEvidence(value: unknown, prefix = ""): MissingEvidenceExplanation[] {
  const explanations: MissingEvidenceExplanation[] = [];

  const visit = (node: unknown, path: string): void => {
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    if (!isRecord(node)) return;
    if (
      (node.status === "unavailable" || node.status === "not_applicable") &&
      typeof node.reason === "string" &&
      typeof node.source === "string"
    ) {
      explanations.push({
        path: path || "root",
        status: node.status,
        reason: node.reason,
        source: node.source as ObservationSource,
      });
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      visit(child, path ? `${path}.${key}` : key);
    }
  };

  visit(value, prefix);
  return explanations;
}
