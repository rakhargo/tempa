import { xdr } from "@stellar/stellar-sdk";
import {
  observed,
  unavailable,
  type Evidence,
  type Observation,
} from "./observation.js";
import { toTypedXdr, type TypedXdr } from "./scval.js";

export type { Evidence, Observation, TypedXdr };

export interface OperationEvidence {
  changes: TypedXdr[];
  contractEvents: TypedXdr[];
  otherEvents: TypedXdr[];
}

export interface ExecutionEvidence {
  metadataVariant: Observation<string>;
  returnValue: Observation<TypedXdr>;
  operations: Observation<OperationEvidence[]>;
  diagnostics: Observation<TypedXdr[]>;
  transactionEvents: Observation<TypedXdr[]>;
  transactionChangesBefore: Observation<TypedXdr[]>;
  transactionChangesAfter: Observation<TypedXdr[]>;
}

/** Keep missing arrays distinct from observed empty arrays. */
export function fieldPresence<T>(
  object: Record<string, unknown>,
  key: string,
  decode: (value: unknown) => T,
): Observation<T> {
  return Object.hasOwn(object, key) ? observed(decode(object[key])) : unavailable(`${key} was not supplied`);
}

/** Decode transaction metadata v4. Unsupported variants remain explicitly unavailable. */
export function decodeExecution(status: "SUCCESS" | "FAILED", resultMetaXdr?: string): ExecutionEvidence {
  if (resultMetaXdr === undefined) {
    return {
      metadataVariant: unavailable("resultMetaXdr was not supplied"),
      returnValue: unavailable("metadata unavailable"),
      operations: unavailable("metadata unavailable"),
      diagnostics: unavailable("metadata unavailable"),
      transactionEvents: unavailable("metadata unavailable"),
      transactionChangesBefore: unavailable("metadata unavailable"),
      transactionChangesAfter: unavailable("metadata unavailable"),
    };
  }
  const metadata = xdr.TransactionMeta.fromXdr(resultMetaXdr, "base64");
  if (metadata.type !== "v4") {
    return {
      metadataVariant: observed(metadata.type),
      returnValue: unavailable("unsupported metadata variant"),
      operations: unavailable("unsupported metadata variant"),
      diagnostics: unavailable("unsupported metadata variant"),
      transactionEvents: unavailable("unsupported metadata variant"),
      transactionChangesBefore: unavailable("unsupported metadata variant"),
      transactionChangesAfter: unavailable("unsupported metadata variant"),
    };
  }
  const meta = metadata.value;
  const result: Observation<TypedXdr> =
    status === "FAILED"
      ? { status: "not_applicable", reason: "transaction failed" }
      : meta.sorobanMeta?.returnValue
        ? observed(toTypedXdr(meta.sorobanMeta.returnValue))
        : unavailable("Soroban return was not supplied");
  return {
    metadataVariant: observed(metadata.type),
    returnValue: result,
    operations: observed(
      meta.operations.map((op) => ({
        changes: op.changes.map(toTypedXdr),
        contractEvents: op.events
          .filter((event) => event.type.name === "contract")
          .map((event) => ({ type: event.type.name, xdr: event.toXDR("base64") })),
        otherEvents: op.events
          .filter((event) => event.type.name !== "contract")
          .map((event) => ({ type: event.type.name, xdr: event.toXDR("base64") })),
      })),
    ),
    diagnostics: observed(
      meta.diagnosticEvents.map((event) => ({ type: event.event.type.name, xdr: event.toXDR("base64") })),
    ),
    transactionEvents: observed(
      meta.events.map((event) => ({ type: event.stage.name, xdr: event.toXDR("base64") })),
    ),
    transactionChangesBefore: observed(meta.txChangesBefore.map(toTypedXdr)),
    transactionChangesAfter: observed(meta.txChangesAfter.map(toTypedXdr)),
  };
}

export interface SimulationEvidence {
  events: Observation<TypedXdr[]>;
  stateChanges: Observation<
    Array<{ type: string; key: TypedXdr; before: Observation<TypedXdr>; after: Observation<TypedXdr> }>
  >;
  returnValue: Observation<TypedXdr>;
}

/** Decode the raw RPC fields before SDK parsing can collapse missing and empty arrays. */
export function decodeSimulation(raw: Record<string, unknown>): SimulationEvidence {
  const entries = (value: unknown): unknown[] => {
    if (!Array.isArray(value)) throw new TypeError("Expected an array");
    return value;
  };
  const object = (value: unknown): Record<string, unknown> => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new TypeError("Expected an object");
    }
    return value as Record<string, unknown>;
  };
  const str = (value: unknown): string => {
    if (typeof value !== "string") throw new TypeError("Expected an XDR string");
    return value;
  };
  const ledgerEntry = (item: Record<string, unknown>, field: string): Observation<TypedXdr> => {
    if (!Object.hasOwn(item, field)) return unavailable(`${field} was not supplied`);
    if (item[field] === null) return { status: "not_applicable", reason: `${field} was null` };
    const entry = xdr.LedgerEntry.fromXdr(str(item[field]), "base64");
    return observed({ type: entry.data.type, xdr: entry.toXDR("base64") });
  };
  const events = fieldPresence(raw, "events", (value) =>
    entries(value).map((item) => {
      const event = xdr.DiagnosticEvent.fromXdr(str(item), "base64");
      return { type: event.event.type.name, xdr: event.toXDR("base64") };
    }),
  );
  const stateChanges = fieldPresence(raw, "stateChanges", (value) =>
    entries(value).map((entry) => {
      const item = object(entry);
      const key = xdr.LedgerKey.fromXdr(str(item.key), "base64");
      return {
        type: str(item.type),
        key: toTypedXdr(key),
        before: ledgerEntry(item, "before"),
        after: ledgerEntry(item, "after"),
      };
    }),
  );
  let returnValue: Observation<TypedXdr> = unavailable("simulation return was not supplied");
  if (typeof raw.error === "string") {
    returnValue = { status: "not_applicable", reason: "simulation failed" };
  } else if (Object.hasOwn(raw, "results")) {
    const results = entries(raw.results);
    if (results.length > 0) {
      const result = object(results[0]);
      if (Object.hasOwn(result, "xdr")) {
        returnValue = observed(toTypedXdr(xdr.ScVal.fromXdr(str(result.xdr), "base64")));
      }
    }
  }
  return { events, stateChanges, returnValue };
}

export interface PreparedResourceEvidence {
  instructions: string;
  diskReadBytes: number;
  writeBytes: number;
  resourceFee: string;
  footprint: {
    readOnly: TypedXdr[];
    readWrite: TypedXdr[];
  };
}

export interface OperationResultEvidence {
  operationType: string;
  code: string;
}

export interface TransactionResultEvidence {
  feeCharged: string;
  transactionResultCode: string;
  operationResults: Observation<OperationResultEvidence[]>;
}

export interface DiagnosticErrorEvidence {
  inSuccessfulCall: boolean;
  errorType: string;
  errorCode: string;
  message?: string;
  actual?: string;
  limit?: string;
}

export type ResourceAttributionKind =
  | "write_bytes_exceeded"
  | "instructions_exceeded"
  | "resource_limit_exceeded"
  | "entry_archived"
  | "insufficient_refundable_fee"
  | "insufficient_fee"
  | "not_resource_related"
  | "inconclusive";

export interface ResourceAttribution {
  kind: ResourceAttributionKind;
  isResourceOrTtl: boolean;
  detail: string;
  actual?: string;
  limit?: string;
}

export interface ResourceDiagnosticsEvidence {
  result: Observation<TransactionResultEvidence>;
  diagnosticsVariant: Observation<string>;
  coreMetrics: Observation<Record<string, string>>;
  errorEvents: Observation<DiagnosticErrorEvidence[]>;
  attribution: Observation<ResourceAttribution>;
}

export function extractPreparedResources(data: xdr.SorobanTransactionData): PreparedResourceEvidence {
  return {
    instructions: String(data.resources.instructions),
    diskReadBytes: data.resources.diskReadBytes,
    writeBytes: data.resources.writeBytes,
    resourceFee: data.resourceFee.toString(),
    footprint: {
      readOnly: data.resources.footprint.readOnly.map(toTypedXdr),
      readWrite: data.resources.footprint.readWrite.map(toTypedXdr),
    },
  };
}

/** Decode declared Soroban resources and footprint keys from simulation transactionData XDR. */
export function decodePreparedResources(transactionDataXdr?: string): Observation<PreparedResourceEvidence> {
  if (transactionDataXdr === undefined) return unavailable("transactionData was not supplied");
  return observed(extractPreparedResources(xdr.SorobanTransactionData.fromXDR(transactionDataXdr, "base64")));
}

export function extractTransactionResult(result: xdr.TransactionResult): TransactionResultEvidence {
  const txCode = result.result.type;
  let operationResults: Observation<OperationResultEvidence[]>;
  if (result.result.type === "txSuccess" || result.result.type === "txFailed") {
    operationResults = observed(
      result.result.value.map((op) => {
        if (op.type !== "opInner") return { operationType: "outer", code: op.type };
        const inner = op.value;
        const innerResult = inner.value as { type?: string } | undefined;
        return {
          operationType: inner.type,
          code: typeof innerResult?.type === "string" ? innerResult.type : inner.type,
        };
      }),
    );
  } else if (
    result.result.type === "txFeeBumpInnerSuccess" ||
    result.result.type === "txFeeBumpInnerFailed"
  ) {
    operationResults = unavailable(`fee-bump inner result is outside initial scope (${txCode})`);
  } else {
    operationResults = { status: "not_applicable", reason: txCode };
  }
  return {
    feeCharged: result.feeCharged.toString(),
    transactionResultCode: txCode,
    operationResults,
  };
}

/** Decode top-level and operation-level result codes from TransactionResult XDR. */
export function decodeTransactionResult(resultXdr?: string): Observation<TransactionResultEvidence> {
  if (resultXdr === undefined) return unavailable("resultXdr was not supplied");
  return observed(extractTransactionResult(xdr.TransactionResult.fromXDR(resultXdr, "base64")));
}

export function extractErrorEvent(event: xdr.DiagnosticEvent): DiagnosticErrorEvidence | null {
  const body = event.event.body.v0;
  const t0 = body.topics[0];
  const t1 = body.topics[1];
  if (t0?.type !== "scvSymbol" || String(t0.value) !== "error" || t1?.type !== "scvError") {
    return null;
  }
  const errorValue = t1.value as { type: string; value?: { name?: string } | number };
  const errorCode =
    typeof errorValue.value === "object" && errorValue.value?.name
      ? errorValue.value.name
      : String(errorValue.value ?? errorValue.type);
  const entry: DiagnosticErrorEvidence = {
    inSuccessfulCall: event.inSuccessfulContractCall,
    errorType: errorValue.type,
    errorCode,
  };
  const payload = body.data;
  if (payload.type === "scvString") {
    entry.message = String(payload.value);
  } else if (payload.type === "scvVec" && Array.isArray(payload.value)) {
    const items = payload.value;
    if (items[0]?.type === "scvString") entry.message = String(items[0].value);
    if (items[1]?.type === "scvU64") entry.actual = String(items[1].value);
    if (items[2]?.type === "scvU64") entry.limit = String(items[2].value);
  }
  return entry;
}

export function summarizeDiagnosticEvents(diagnosticEvents: readonly xdr.DiagnosticEvent[]): {
  coreMetrics: Record<string, string>;
  errorEvents: DiagnosticErrorEvidence[];
} {
  const coreMetrics: Record<string, string> = {};
  const errorEvents: DiagnosticErrorEvidence[] = [];
  for (const de of diagnosticEvents) {
    const body = de.event.body.v0;
    const t0 = body.topics[0];
    const t1 = body.topics[1];
    if (
      t0?.type === "scvSymbol" &&
      String(t0.value) === "core_metrics" &&
      t1?.type === "scvSymbol" &&
      body.data.type === "scvU64"
    ) {
      coreMetrics[String(t1.value)] = String(body.data.value);
    }
    const err = extractErrorEvent(de);
    if (err) errorEvents.push(err);
  }
  return { coreMetrics, errorEvents };
}

/** Decode result codes, diagnostic metrics and conservative resource/TTL attribution. */
export function decodeResourceDiagnostics(
  status: "SUCCESS" | "FAILED",
  resultXdr?: string,
  resultMetaXdr?: string,
): ResourceDiagnosticsEvidence {
  const result = decodeTransactionResult(resultXdr);
  let diagnosticsVariant: Observation<string>;
  let coreMetrics: Observation<Record<string, string>>;
  let errorEvents: Observation<DiagnosticErrorEvidence[]>;

  if (resultMetaXdr === undefined) {
    diagnosticsVariant = unavailable("resultMetaXdr was not supplied");
    coreMetrics = unavailable("metadata unavailable");
    errorEvents = unavailable("metadata unavailable");
  } else {
    const meta = xdr.TransactionMeta.fromXdr(resultMetaXdr, "base64");
    diagnosticsVariant = observed(meta.type);
    if (meta.type !== "v4") {
      coreMetrics = unavailable("unsupported metadata variant");
      errorEvents = unavailable("unsupported metadata variant");
    } else {
      const summary = summarizeDiagnosticEvents(meta.value.diagnosticEvents);
      coreMetrics = observed(summary.coreMetrics);
      errorEvents = observed(summary.errorEvents);
    }
  }

  let attribution: Observation<ResourceAttribution>;
  if (status === "SUCCESS") {
    attribution = { status: "not_applicable", reason: "transaction succeeded" };
  } else if (result.status !== "observed") {
    attribution = unavailable(result.reason);
  } else {
    attribution = attributeFailure(result.value, errorEvents);
  }

  return { result, diagnosticsVariant, coreMetrics, errorEvents, attribution };
}

export function attributeFailure(
  result: TransactionResultEvidence,
  errorEvents: Observation<DiagnosticErrorEvidence[]>,
): Observation<ResourceAttribution> {
  if (result.transactionResultCode === "txSuccess") {
    return { status: "not_applicable", reason: "transaction succeeded" };
  }
  if (result.transactionResultCode === "txInsufficientFee") {
    return observed({ kind: "insufficient_fee", isResourceOrTtl: true, detail: "txInsufficientFee" });
  }
  if (result.operationResults.status === "observed") {
    const opCodes = result.operationResults.value.map((op) => op.code);
    if (opCodes.includes("invokeHostFunctionResourceLimitExceeded")) {
      const budgetErr =
        errorEvents.status === "observed"
          ? errorEvents.value.find(
              (e) =>
                e.errorType === "sceBudget" &&
                e.errorCode === "scecExceededLimit" &&
                e.actual !== undefined &&
                e.limit !== undefined,
            )
          : undefined;
      if (budgetErr?.message === "operation byte-write resources exceeds amount specified") {
        return observed({
          kind: "write_bytes_exceeded",
          isResourceOrTtl: true,
          detail: budgetErr.message,
          ...(budgetErr.actual !== undefined ? { actual: budgetErr.actual } : {}),
          ...(budgetErr.limit !== undefined ? { limit: budgetErr.limit } : {}),
        });
      }
      if (budgetErr?.message === "operation instructions exceeds amount specified") {
        return observed({
          kind: "instructions_exceeded",
          isResourceOrTtl: true,
          detail: budgetErr.message,
          ...(budgetErr.actual !== undefined ? { actual: budgetErr.actual } : {}),
          ...(budgetErr.limit !== undefined ? { limit: budgetErr.limit } : {}),
        });
      }
      return observed({
        kind: "resource_limit_exceeded",
        isResourceOrTtl: true,
        detail: budgetErr?.message ?? "invokeHostFunctionResourceLimitExceeded",
      });
    }
    if (opCodes.includes("invokeHostFunctionEntryArchived")) {
      return observed({
        kind: "entry_archived",
        isResourceOrTtl: true,
        detail: "invokeHostFunctionEntryArchived",
      });
    }
    if (opCodes.includes("invokeHostFunctionInsufficientRefundableFee")) {
      return observed({
        kind: "insufficient_refundable_fee",
        isResourceOrTtl: true,
        detail: "invokeHostFunctionInsufficientRefundableFee",
      });
    }
    if (opCodes.includes("invokeHostFunctionTrapped")) {
      return observed({
        kind: "not_resource_related",
        isResourceOrTtl: false,
        detail: "invokeHostFunctionTrapped",
      });
    }
  }
  return observed({
    kind: "inconclusive",
    isResourceOrTtl: false,
    detail: result.transactionResultCode,
  });
}
