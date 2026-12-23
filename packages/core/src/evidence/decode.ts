import { xdr } from "@stellar/stellar-sdk";

/** Provisional evidence shape for the protocol-30 investigation. XDR is retained losslessly. */
export type Observation<T> =
  | { status: "observed"; value: T }
  | { status: "unavailable"; reason: string }
  | { status: "not_applicable"; reason: string };

export interface TypedXdr { type: string; xdr: string }
export interface OperationEvidence { changes: TypedXdr[]; contractEvents: TypedXdr[]; otherEvents: TypedXdr[] }
export interface ExecutionEvidence {
  metadataVariant: Observation<string>;
  returnValue: Observation<TypedXdr>;
  operations: Observation<OperationEvidence[]>;
  diagnostics: Observation<TypedXdr[]>;
  transactionEvents: Observation<TypedXdr[]>;
  transactionChangesBefore: Observation<TypedXdr[]>;
  transactionChangesAfter: Observation<TypedXdr[]>;
}
const absent = <T>(reason: string): Observation<T> => ({ status: "unavailable", reason });
const observed = <T>(value: T): Observation<T> => ({ status: "observed", value });
const typed = (value: { type: string; toXDR(format: "base64"): string }): TypedXdr => ({ type: value.type, xdr: value.toXDR("base64") });

/** Keep missing arrays distinct from observed empty arrays. */
export function fieldPresence<T>(object: Record<string, unknown>, key: string, decode: (value: unknown) => T): Observation<T> {
  return Object.hasOwn(object, key) ? observed(decode(object[key])) : absent(`${key} was not supplied`);
}

/** Decode transaction metadata v4. Unsupported variants remain explicitly unavailable. */
export function decodeExecution(status: "SUCCESS" | "FAILED", resultMetaXdr?: string): ExecutionEvidence {
  if (resultMetaXdr === undefined) return {
    metadataVariant: absent("resultMetaXdr was not supplied"), returnValue: absent("metadata unavailable"),
    operations: absent("metadata unavailable"), diagnostics: absent("metadata unavailable"), transactionEvents: absent("metadata unavailable"),
    transactionChangesBefore: absent("metadata unavailable"), transactionChangesAfter: absent("metadata unavailable"),
  };
  const metadata = xdr.TransactionMeta.fromXdr(resultMetaXdr, "base64");
  if (metadata.type !== "v4") return {
    metadataVariant: observed(metadata.type), returnValue: absent("unsupported metadata variant"),
    operations: absent("unsupported metadata variant"), diagnostics: absent("unsupported metadata variant"), transactionEvents: absent("unsupported metadata variant"),
    transactionChangesBefore: absent("unsupported metadata variant"), transactionChangesAfter: absent("unsupported metadata variant"),
  };
  const meta = metadata.value;
  const result: Observation<TypedXdr> = status === "FAILED"
    ? {status: "not_applicable", reason: "transaction failed"}
    : meta.sorobanMeta?.returnValue ? observed(typed(meta.sorobanMeta.returnValue)) : absent("Soroban return was not supplied");
  return {
    metadataVariant: observed(metadata.type), returnValue: result,
    operations: observed(meta.operations.map((op) => ({
      changes: op.changes.map(typed),
      contractEvents: op.events.filter((event) => event.type.name === "contract").map((event) => ({type: event.type.name, xdr: event.toXDR("base64")})),
      otherEvents: op.events.filter((event) => event.type.name !== "contract").map((event) => ({type: event.type.name, xdr: event.toXDR("base64")})),
    }))),
    diagnostics: observed(meta.diagnosticEvents.map((event) => ({type: event.event.type.name, xdr: event.toXDR("base64")}))),
    transactionEvents: observed(meta.events.map((event) => ({type: event.stage.name, xdr: event.toXDR("base64")}))),
    transactionChangesBefore: observed(meta.txChangesBefore.map(typed)),
    transactionChangesAfter: observed(meta.txChangesAfter.map(typed)),
  };
}

export interface SimulationEvidence {
  events: Observation<TypedXdr[]>;
  stateChanges: Observation<Array<{type: string; key: TypedXdr; before: Observation<TypedXdr>; after: Observation<TypedXdr>}>>;
  returnValue: Observation<TypedXdr>;
}

/** Decode the raw RPC fields before SDK parsing can collapse missing and empty arrays. */
export function decodeSimulation(raw: Record<string, unknown>): SimulationEvidence {
  const entries = (value: unknown): unknown[] => {
    if (!Array.isArray(value)) throw new TypeError("Expected an array");
    return value;
  };
  const object = (value: unknown): Record<string, unknown> => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw new TypeError("Expected an object");
    return value as Record<string, unknown>;
  };
  const string = (value: unknown): string => {
    if (typeof value !== "string") throw new TypeError("Expected an XDR string");
    return value;
  };
  const ledgerEntry = (item: Record<string, unknown>, field: string): Observation<TypedXdr> => {
    if (!Object.hasOwn(item, field)) return absent(`${field} was not supplied`);
    if (item[field] === null) return {status:"not_applicable",reason:`${field} was null`};
    const entry = xdr.LedgerEntry.fromXdr(string(item[field]), "base64");
    return observed({type:entry.data.type,xdr:entry.toXDR("base64")});
  };
  const events = fieldPresence(raw, "events", (value) => entries(value).map((item) => {
    const event = xdr.DiagnosticEvent.fromXdr(string(item), "base64");
    return {type:event.event.type.name,xdr:event.toXDR("base64")};
  }));
  const stateChanges = fieldPresence(raw, "stateChanges", (value) => entries(value).map((entry) => {
    const item = object(entry);
    const key = xdr.LedgerKey.fromXdr(string(item.key), "base64");
    return {type:string(item.type),key:typed(key),before:ledgerEntry(item,"before"),after:ledgerEntry(item,"after")};
  }));
  let returnValue: Observation<TypedXdr> = absent("simulation return was not supplied");
  if (typeof raw.error === "string") returnValue = {status:"not_applicable",reason:"simulation failed"};
  else if (Object.hasOwn(raw,"results")) {
    const results = entries(raw.results);
    if (results.length > 0) {
      const result = object(results[0]);
      if (Object.hasOwn(result,"xdr")) returnValue = observed(typed(xdr.ScVal.fromXdr(string(result.xdr),"base64")));
    }
  }
  return {events,stateChanges,returnValue};
}
