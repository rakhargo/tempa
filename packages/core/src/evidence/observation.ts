export type ObservationSource =
  | "rpc:simulateTransaction"
  | "rpc:getTransaction"
  | "rpc:sendTransaction"
  | "xdr:SorobanTransactionData"
  | "xdr:TransactionResult"
  | "xdr:TransactionMeta:v4"
  | "xdr:TransactionMeta"
  | "derived"
  | "input";

/** Shared tripartite evidence availability wrapper across scenario, baseline and normalized captures. */
export type Observation<T> =
  | { status: "observed"; value: T }
  | { status: "unavailable"; reason: string }
  | { status: "not_applicable"; reason: string };

/** Canonical alias shared between runner baselines and normalized evidence adapters. */
export type Evidence<T> = Observation<T>;

/** Normalized observation preserving provenance alongside field availability. */
export type SourcedObservation<T> = Observation<T> & { source: ObservationSource };

export function observed<T>(value: T): Observation<T> {
  return { status: "observed", value };
}

export function unavailable<T = never>(reason: string): Observation<T> {
  return { status: "unavailable", reason };
}

export function notApplicable<T = never>(reason: string): Observation<T> {
  return { status: "not_applicable", reason };
}

export function sourcedObserved<T>(value: T, source: ObservationSource): SourcedObservation<T> {
  return { status: "observed", value, source };
}

export function sourcedUnavailable<T = never>(reason: string, source: ObservationSource): SourcedObservation<T> {
  return { status: "unavailable", reason, source };
}

export function sourcedNotApplicable<T = never>(reason: string, source: ObservationSource): SourcedObservation<T> {
  return { status: "not_applicable", reason, source };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Check raw JSON key ownership so missing fields never collapse into empty arrays. */
export function readRawField(
  object: Record<string, unknown>,
  key: string,
  source: ObservationSource,
): { present: true; value: unknown } | { present: false; absent: SourcedObservation<never> } {
  if (!Object.hasOwn(object, key) || object[key] === undefined) {
    return { present: false, absent: sourcedUnavailable(`${key} was not supplied`, source) };
  }
  return { present: true, value: object[key] };
}

export function safeParseXdr<T>(
  label: string,
  raw: unknown,
  parse: (encoded: string) => T,
): { ok: true; value: T } | { ok: false; reason: string } {
  if (typeof raw !== "string" || raw.length === 0) {
    return { ok: false, reason: `${label} is missing or not a non-empty base64 XDR string` };
  }
  try {
    return { ok: true, value: parse(raw) };
  } catch {
    return { ok: false, reason: `Malformed ${label} XDR` };
  }
}
