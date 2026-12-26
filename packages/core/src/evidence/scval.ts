import { createHash } from "node:crypto";
import { Address, StrKey, scValToBigInt, xdr } from "@stellar/stellar-sdk";
import type { ObservationSource } from "./observation.js";

export interface TypedXdr {
  type: string;
  xdr: string;
}

export function toTypedXdr(value: { type: string; toXDR(format: "base64"): string }): TypedXdr {
  return { type: value.type, xdr: value.toXDR("base64") };
}

export type IntegerKind = "u32" | "i32" | "u64" | "i64" | "u128" | "i128" | "u256" | "i256";

export type NormalizedScVal =
  | { kind: "void"; raw: TypedXdr }
  | { kind: "bool"; value: boolean; raw: TypedXdr }
  | { kind: IntegerKind; value: string; raw: TypedXdr }
  | { kind: "symbol"; value: string; raw: TypedXdr }
  | { kind: "string"; value: string; raw: TypedXdr }
  | { kind: "bytes"; byteLength: number; sha256: string; headHex: string; raw: TypedXdr }
  | { kind: "address"; value: string; raw: TypedXdr }
  | { kind: "timepoint" | "duration"; value: string; raw: TypedXdr }
  | { kind: "error"; errorType: string; code: string; raw: TypedXdr }
  | { kind: "vec"; items: NormalizedScVal[]; raw: TypedXdr }
  | { kind: "map"; entries: Array<{ key: NormalizedScVal; val: NormalizedScVal }>; raw: TypedXdr }
  | { kind: "unsupported"; scValType: string; raw: TypedXdr };

/** Recover an exact bigint from any normalized integer ScVal without lossy Number coercion. */
export function toExactBigInt(value: NormalizedScVal): bigint | null {
  switch (value.kind) {
    case "u32":
    case "i32":
    case "u64":
    case "i64":
    case "u128":
    case "i128":
    case "u256":
    case "i256":
      return BigInt(value.value);
    default:
      return null;
  }
}

export function normalizeScVal(scval: xdr.ScVal): NormalizedScVal {
  const raw = toTypedXdr(scval);
  switch (scval.type) {
    case "scvVoid":
      return { kind: "void", raw };
    case "scvBool":
      return { kind: "bool", value: scval.value, raw };
    case "scvU32":
      return { kind: "u32", value: String(scval.value), raw };
    case "scvI32":
      return { kind: "i32", value: String(scval.value), raw };
    case "scvU64":
      return { kind: "u64", value: scValToBigInt(scval).toString(), raw };
    case "scvI64":
      return { kind: "i64", value: scValToBigInt(scval).toString(), raw };
    case "scvU128":
      return { kind: "u128", value: scValToBigInt(scval).toString(), raw };
    case "scvI128":
      return { kind: "i128", value: scValToBigInt(scval).toString(), raw };
    case "scvU256":
      return { kind: "u256", value: scValToBigInt(scval).toString(), raw };
    case "scvI256":
      return { kind: "i256", value: scValToBigInt(scval).toString(), raw };
    case "scvTimepoint":
      return { kind: "timepoint", value: scval.value.toString(), raw };
    case "scvDuration":
      return { kind: "duration", value: scval.value.toString(), raw };
    case "scvSymbol":
      return { kind: "symbol", value: String(scval.value), raw };
    case "scvString":
      return { kind: "string", value: String(scval.value), raw };
    case "scvBytes": {
      const bytes = Buffer.from(scval.value.value);
      return {
        kind: "bytes",
        byteLength: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        headHex: bytes.subarray(0, 16).toString("hex"),
        raw,
      };
    }
    case "scvAddress":
      return { kind: "address", value: Address.fromScAddress(scval.value).toString(), raw };
    case "scvError": {
      const err = scval.value as { type: string; value?: { name?: string } | number };
      const code =
        typeof err.value === "object" && err.value?.name ? err.value.name : String(err.value ?? err.type);
      return { kind: "error", errorType: err.type, code, raw };
    }
    case "scvVec":
      return { kind: "vec", items: (scval.value ?? []).map(normalizeScVal), raw };
    case "scvMap":
      return {
        kind: "map",
        entries: (scval.value ?? []).map((entry) => ({
          key: normalizeScVal(entry.key),
          val: normalizeScVal(entry.val),
        })),
        raw,
      };
    default:
      return { kind: "unsupported", scValType: scval.type, raw };
  }
}

export interface NormalizedContractEvent {
  kind: "contract" | "system" | "diagnostic";
  contractId: string | null;
  topics: NormalizedScVal[];
  data: NormalizedScVal;
  inSuccessfulContractCall: boolean;
  source: ObservationSource;
  raw: TypedXdr;
}

export function normalizeContractEvent(
  event: xdr.ContractEvent,
  inSuccessfulContractCall: boolean,
  source: ObservationSource,
): NormalizedContractEvent {
  const kindName = event.type.name;
  const kind: NormalizedContractEvent["kind"] =
    kindName === "contract" || kindName === "system" ? kindName : "diagnostic";
  const body = event.body.v0;
  return {
    kind,
    contractId: event.contractId ? StrKey.encodeContract(event.contractId.value) : null,
    topics: body.topics.map(normalizeScVal),
    data: normalizeScVal(body.data),
    inSuccessfulContractCall,
    source,
    raw: { type: event.type.name, xdr: event.toXDR("base64") },
  };
}

export function normalizeDiagnosticEvent(
  de: xdr.DiagnosticEvent,
  source: ObservationSource,
): NormalizedContractEvent {
  const normalized = normalizeContractEvent(de.event, de.inSuccessfulContractCall, source);
  return {
    ...normalized,
    raw: { type: de.event.type.name, xdr: de.toXDR("base64") },
  };
}

export type NormalizedDurability = "persistent" | "temporary";

export interface NormalizedLedgerKey {
  canonicalKey: string;
  entryType: string;
  contractId?: string;
  durability?: NormalizedDurability;
  dataKey?: NormalizedScVal;
  accountId?: string;
  codeHash?: string;
  ttlKeyHash?: string;
  raw: TypedXdr;
}

function normalizeDurability(durability: xdr.ContractDataDurability): NormalizedDurability {
  return durability.name === "temporary" ? "temporary" : "persistent";
}

function encodeAccountId(pk: xdr.PublicKey): string {
  return StrKey.encodeEd25519PublicKey(pk.value.value);
}

export function normalizeLedgerKey(key: xdr.LedgerKey): NormalizedLedgerKey {
  const raw = toTypedXdr(key);
  const canonicalKey = raw.xdr;
  switch (key.type) {
    case "contractData":
      return {
        canonicalKey,
        entryType: key.type,
        contractId: Address.fromScAddress(key.value.contract).toString(),
        durability: normalizeDurability(key.value.durability),
        dataKey: normalizeScVal(key.value.key),
        raw,
      };
    case "contractCode":
      return {
        canonicalKey,
        entryType: key.type,
        codeHash: Buffer.from(key.value.hash.value).toString("hex"),
        raw,
      };
    case "account":
      return {
        canonicalKey,
        entryType: key.type,
        accountId: encodeAccountId(key.value.accountId),
        raw,
      };
    case "ttl":
      return {
        canonicalKey,
        entryType: key.type,
        ttlKeyHash: Buffer.from(key.value.keyHash.value).toString("hex"),
        raw,
      };
    default:
      return { canonicalKey, entryType: key.type, raw };
  }
}

export function ledgerKeyFromEntry(entry: xdr.LedgerEntry): xdr.LedgerKey | null {
  switch (entry.data.type) {
    case "contractData":
      return xdr.LedgerKey.contractData(
        new xdr.LedgerKeyContractData({
          contract: entry.data.value.contract,
          key: entry.data.value.key,
          durability: entry.data.value.durability,
        }),
      );
    case "contractCode":
      return xdr.LedgerKey.contractCode(
        new xdr.LedgerKeyContractCode({ hash: entry.data.value.hash }),
      );
    case "account":
      return xdr.LedgerKey.account(
        new xdr.LedgerKeyAccount({ accountId: entry.data.value.accountId }),
      );
    case "ttl":
      return xdr.LedgerKey.ttl(
        new xdr.LedgerKeyTtl({ keyHash: entry.data.value.keyHash }),
      );
    default:
      return null;
  }
}

export interface NormalizedLedgerEntry {
  entryType: string;
  canonicalKey: string | null;
  lastModifiedLedgerSeq: number;
  contractData?: {
    contractId: string;
    durability: NormalizedDurability;
    key: NormalizedScVal;
    val: NormalizedScVal;
  };
  account?: {
    accountId: string;
    balance: string;
    seqNum: string;
  };
  ttl?: {
    keyHash: string;
    liveUntilLedgerSeq: number;
  };
  contractCode?: {
    hash: string;
    byteLength: number;
  };
  raw: TypedXdr;
}

export function normalizeLedgerEntry(entry: xdr.LedgerEntry): NormalizedLedgerEntry {
  const key = ledgerKeyFromEntry(entry);
  const canonicalKey = key ? key.toXDR("base64") : null;
  const raw: TypedXdr = { type: entry.data.type, xdr: entry.toXDR("base64") };
  const base = {
    entryType: entry.data.type,
    canonicalKey,
    lastModifiedLedgerSeq: entry.lastModifiedLedgerSeq,
    raw,
  };
  switch (entry.data.type) {
    case "contractData":
      return {
        ...base,
        contractData: {
          contractId: Address.fromScAddress(entry.data.value.contract).toString(),
          durability: normalizeDurability(entry.data.value.durability),
          key: normalizeScVal(entry.data.value.key),
          val: normalizeScVal(entry.data.value.val),
        },
      };
    case "account":
      return {
        ...base,
        account: {
          accountId: encodeAccountId(entry.data.value.accountId),
          balance: entry.data.value.balance.toString(),
          seqNum: entry.data.value.seqNum.toString(),
        },
      };
    case "ttl":
      return {
        ...base,
        ttl: {
          keyHash: Buffer.from(entry.data.value.keyHash.value).toString("hex"),
          liveUntilLedgerSeq: entry.data.value.liveUntilLedgerSeq,
        },
      };
    case "contractCode":
      return {
        ...base,
        contractCode: {
          hash: Buffer.from(entry.data.value.hash.value).toString("hex"),
          byteLength: entry.data.value.code.length,
        },
      };
    default:
      return base;
  }
}
