import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Address, Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import {
  explainMissingEvidence,
  normalizeAttemptEvidence,
  normalizeExecutionEvidence,
  normalizeScVal,
  normalizeSimulationEvidence,
  observed,
  sourcedObserved,
  toExactBigInt,
  type BaselineReport,
  type Evidence,
  type NormalizedAttemptEvidence,
  type Observation,
} from "../src/index.js";

const fromEvidence = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/evidence/${name}`, import.meta.url), "utf8")) as T;

interface CaptureAttempt {
  mode: string;
  status: string;
  simulation: Record<string, unknown>;
  execution?: Record<string, unknown> | null;
  interleaver?: Record<string, unknown>;
}

const tmp003 = fromEvidence<{ contract: string; attempts: CaptureAttempt[] }>("TMP-003.json");
const tmp004 = fromEvidence<{
  contract: string;
  readOnlySimulation: Record<string, unknown>;
  failedSimulation: Record<string, unknown>;
  includedFailure: Record<string, unknown>;
}>("TMP-004.json");
const tmp005 = fromEvidence<{ contract: string; attempts: CaptureAttempt[] }>("TMP-005.json");
const tmp006 = fromEvidence<BaselineReport>("TMP-006.json");

function makeSyntheticV4Meta(ops: xdr.OperationMetaV2[], txChangesBefore: xdr.LedgerEntryChange[] = []): string {
  const meta = xdr.TransactionMeta.v4(
    new xdr.TransactionMetaV4({
      ext: xdr.ExtensionPoint.v0(),
      txChangesBefore,
      operations: ops,
      txChangesAfter: [],
      sorobanMeta: null,
      events: [],
      diagnosticEvents: [],
    }),
  );
  return meta.toXDR("base64");
}

function makeContractDataEntry(contractId: string, keySym: string, u32Val: number, ledgerSeq = 100): xdr.LedgerEntry {
  return new xdr.LedgerEntry({
    lastModifiedLedgerSeq: ledgerSeq,
    data: xdr.LedgerEntryData.contractData(
      new xdr.ContractDataEntry({
        ext: xdr.ExtensionPoint.v0(),
        contract: Address.fromString(contractId).toScAddress(),
        key: nativeToScVal(keySym, { type: "symbol" }),
        durability: xdr.ContractDataDurability.persistent,
        val: nativeToScVal(u32Val, { type: "u32" }),
      }),
    ),
    ext: xdr.LedgerEntryExt.v0(),
  });
}

describe("TMP-010 consolidated Observation/Evidence & typed ScVal values", () => {
  it("consolidates Observation<T> and Evidence<T> with compatible observation constructors", () => {
    const obs: Observation<string> = observed("ok");
    const ev: Evidence<string> = obs;
    const sourced: Evidence<string> = sourcedObserved("ok", "derived");
    expect(ev).toEqual({ status: "observed", value: "ok" });
    expect(sourced.status).toBe("observed");
  });

  it("normalizes exact integer types to canonical decimal strings without Number loss", () => {
    const u64Max = 18_446_744_073_709_551_615n;
    const i128Min = -170_141_183_460_469_231_731_687_303_715_884_105_728n;
    const u256Max = (1n << 256n) - 1n;

    const nU64 = normalizeScVal(nativeToScVal(u64Max, { type: "u64" }));
    const nI128 = normalizeScVal(nativeToScVal(i128Min, { type: "i128" }));
    const nU256 = normalizeScVal(nativeToScVal(u256Max, { type: "u256" }));
    const nVoid = normalizeScVal(xdr.ScVal.scvVoid());
    const nBool = normalizeScVal(nativeToScVal(true, { type: "bool" }));
    const nBytes = normalizeScVal(nativeToScVal(Buffer.from("abcd", "hex"), { type: "bytes" }));

    expect(nU64).toMatchObject({ kind: "u64", value: u64Max.toString() });
    expect(nI128).toMatchObject({ kind: "i128", value: i128Min.toString() });
    expect(nU256).toMatchObject({ kind: "u256", value: u256Max.toString() });
    expect(toExactBigInt(nU64)).toBe(u64Max);
    expect(toExactBigInt(nI128)).toBe(i128Min);
    expect(toExactBigInt(nU256)).toBe(u256Max);
    expect(toExactBigInt(nVoid)).toBeNull();
    expect(nBool).toMatchObject({ kind: "bool", value: true });
    expect(nBytes).toMatchObject({ kind: "bytes", byteLength: 2, headHex: "abcd" });
  });
});

describe("TMP-010 real protocol-30 FX-01, FX-04, TMP-004 and TMP-006 captures", () => {
  it("normalizes FX-01 control & interleaved attempts, matching ledger keys and separating fees/diagnostics", () => {
    const control = tmp003.attempts.find((a) => a.mode === "control")!;
    const normControl = normalizeAttemptEvidence({ simulation: control.simulation, execution: control.execution });

    expect(normControl.simulation.outcome).toEqual({
      status: "observed",
      value: "SUCCESS",
      source: "rpc:simulateTransaction",
    });
    expect(normControl.simulation.returnValue).toMatchObject({
      status: "observed",
      value: { kind: "u32", value: "11" },
      source: "rpc:simulateTransaction",
    });
    expect(normControl.simulation.contractEvents).toMatchObject({
      status: "observed",
      value: [
        {
          kind: "contract",
          contractId: tmp003.contract,
          topics: [{ kind: "symbol", value: "increment" }],
          data: { kind: "u32", value: "11" },
          inSuccessfulContractCall: true,
        },
      ],
    });
    expect(normControl.execution.outcome).toMatchObject({
      status: "observed",
      value: { kind: "SUCCESS", included: true },
      source: "rpc:getTransaction",
    });
    expect(normControl.execution.returnValue).toMatchObject({
      status: "observed",
      value: { kind: "u32", value: "11" },
      source: "xdr:TransactionMeta:v4",
    });
    expect(normControl.execution.contractEvents).toMatchObject({
      status: "observed",
      value: [
        {
          kind: "contract",
          contractId: tmp003.contract,
          topics: [{ kind: "symbol", value: "increment" }],
          data: { kind: "u32", value: "11" },
        },
      ],
      source: "xdr:TransactionMeta:v4",
    });
    expect(normControl.execution.bookkeeping.feeAndSequenceChanges.status).toBe("observed");
    if (normControl.execution.bookkeeping.feeAndSequenceChanges.status === "observed") {
      expect(normControl.execution.bookkeeping.feeAndSequenceChanges.value[0]?.key.entryType).toBe("account");
    }
    expect(normControl.execution.bookkeeping.transactionEvents.status).toBe("observed");
    if (normControl.execution.bookkeeping.transactionEvents.status === "observed") {
      expect(normControl.execution.bookkeeping.transactionEvents.value.length).toBeGreaterThan(0);
    }

    expect(normControl.ledgerDistance).toEqual({
      status: "observed",
      value: {
        simulationLedger: Number(control.simulation.latestLedger),
        executionLedger: Number(control.execution!.ledger),
        ledgers: String(BigInt(control.execution!.ledger as number) - BigInt(control.simulation.latestLedger as number)),
      },
      source: "derived",
    });
    expect(normControl.matchedStateChanges.status).toBe("observed");
    if (normControl.matchedStateChanges.status !== "observed") throw new Error("Expected matchedStateChanges");
    expect(normControl.matchedStateChanges.value).toHaveLength(1);
    const match = normControl.matchedStateChanges.value[0]!;
    expect(match.key).toMatchObject({
      entryType: "contractData",
      contractId: tmp003.contract,
      durability: "persistent",
      dataKey: { kind: "symbol", value: "counter" },
    });
    expect(match.simulation?.before).toMatchObject({ status: "observed", value: { contractData: { val: { kind: "u32", value: "10" } } } });
    expect(match.simulation?.after).toMatchObject({ status: "observed", value: { contractData: { val: { kind: "u32", value: "11" } } } });
    expect(match.execution?.before).toMatchObject({ status: "observed", value: { contractData: { val: { kind: "u32", value: "10" } } } });
    expect(match.execution?.after).toMatchObject({ status: "observed", value: { contractData: { val: { kind: "u32", value: "11" } } } });

    // Interleaved FX-01 matches simulated 10->11 against actual 20->21 under the exact same canonical LedgerKey.
    const interleaved = tmp003.attempts.find((a) => a.mode === "interleaved")!;
    const normInterleaved = normalizeAttemptEvidence({
      simulation: interleaved.simulation,
      execution: interleaved.execution,
    });
    expect(normInterleaved.execution.returnValue).toMatchObject({
      status: "observed",
      value: { kind: "u32", value: "21" },
    });
    if (normInterleaved.matchedStateChanges.status !== "observed") throw new Error("Expected interleaved match");
    expect(normInterleaved.matchedStateChanges.value[0]?.simulation?.after).toMatchObject({
      status: "observed",
      value: { contractData: { val: { kind: "u32", value: "11" } } },
    });
    expect(normInterleaved.matchedStateChanges.value[0]?.execution?.after).toMatchObject({
      status: "observed",
      value: { contractData: { val: { kind: "u32", value: "21" } } },
    });
  });

  it("normalizes FX-04 resource successes and limit failures while keeping rolled-back events only in diagnostics", () => {
    const control = tmp005.attempts.find((a) => a.mode === "control")!;
    const writeExceeded = tmp005.attempts.find((a) => a.mode === "write_bytes_exceeded")!;
    const insnExceeded = tmp005.attempts.find((a) => a.mode === "instructions_exceeded")!;

    const normControl = normalizeAttemptEvidence({ simulation: control.simulation, execution: control.execution });
    expect(normControl.simulation.resources).toMatchObject({
      status: "observed",
      value: { writeBytes: expect.any(Number), instructions: expect.any(String) },
      source: "xdr:SorobanTransactionData",
    });
    expect(normControl.execution.contractEvents).toMatchObject({
      status: "observed",
      value: [{ topics: [{ kind: "symbol", value: "touch_write" }], data: { kind: "vec" } }],
    });
    expect(normControl.matchedStateChanges.status).toBe("observed");
    if (normControl.matchedStateChanges.status === "observed") {
      expect(normControl.matchedStateChanges.value[0]?.execution?.after).toMatchObject({
        status: "observed",
        value: { contractData: { val: { kind: "bytes", byteLength: 32, headHex: /^62/ } } },
      });
    }

    for (const [attempt, expectedKind] of [
      [writeExceeded, "write_bytes_exceeded"],
      [insnExceeded, "instructions_exceeded"],
    ] as const) {
      const normFail = normalizeAttemptEvidence({ simulation: attempt.simulation, execution: attempt.execution });
      expect(normFail.execution.outcome).toMatchObject({
        status: "observed",
        value: { kind: "FAILED", included: true },
      });
      expect(normFail.execution.returnValue.status).toBe("not_applicable");
      expect(normFail.execution.contractEvents).toEqual({
        status: "observed",
        value: [],
        source: "xdr:TransactionMeta:v4",
      });
      expect(normFail.execution.stateChanges).toEqual({
        status: "observed",
        value: [],
        source: "xdr:TransactionMeta:v4",
      });
      expect(normFail.execution.diagnostics.diagnosticEvents.status).toBe("observed");
      expect(normFail.execution.diagnostics.resourceAttribution).toMatchObject({
        status: "observed",
        value: { kind: expectedKind, isResourceOrTtl: true },
      });
      expect(normFail.matchedStateChanges.status).toBe("observed");
      if (normFail.matchedStateChanges.status === "observed") {
        expect(normFail.matchedStateChanges.value[0]?.execution).toBeNull();
      }
    }
  });

  it("normalizes TMP-004 read-only missing stateChanges, failed simulation, included trap, and TMP-006 baseline", () => {
    const readOnly = normalizeSimulationEvidence(tmp004.readOnlySimulation);
    expect(readOnly.returnValue).toMatchObject({ status: "observed", value: { kind: "u32", value: "10" } });
    expect(readOnly.stateChanges).toEqual({
      status: "unavailable",
      reason: "stateChanges was not supplied",
      source: "rpc:simulateTransaction",
    });

    const failedSim = normalizeSimulationEvidence(tmp004.failedSimulation);
    expect(failedSim.outcome).toEqual({ status: "observed", value: "FAILED", source: "rpc:simulateTransaction" });
    expect(failedSim.returnValue.status).toBe("not_applicable");
    expect(failedSim.contractEvents.status).toBe("not_applicable");
    expect(failedSim.diagnosticEvents.status).toBe("observed");

    const includedTrap = normalizeExecutionEvidence(tmp004.includedFailure);
    expect(includedTrap.outcome).toMatchObject({ status: "observed", value: { kind: "FAILED", included: true } });
    expect(includedTrap.contractEvents).toEqual({ status: "observed", value: [], source: "xdr:TransactionMeta:v4" });
    expect(includedTrap.diagnostics.rpcContractEventsCount.status).toBe("unavailable");
    expect(includedTrap.diagnostics.resourceAttribution).toMatchObject({
      status: "observed",
      value: { kind: "not_resource_related", isResourceOrTtl: false, detail: "invokeHostFunctionTrapped" },
    });

    const baselineNorm = normalizeSimulationEvidence(tmp006.baseline);
    expect(baselineNorm.ledger).toEqual({ status: "observed", value: 2829, source: "rpc:simulateTransaction" });
    expect(baselineNorm.returnValue).toMatchObject({ status: "observed", value: { kind: "u32", value: "11" } });
  });
});

describe("TMP-010 synthetic non-included states, malformed inputs, variants and bookkeeping separation", () => {
  it("distinguishes REJECTED (with sendTransaction error XDR/hash), TIMEOUT, CANCELLED, and NOT_SUBMITTED", () => {
    const rejectedB = tmp005.attempts.find((a) => a.mode === "rejected_b")!;
    const rejectedResp = rejectedB.interleaver?.response as Record<string, unknown>;
    const rejectedAttempt = normalizeAttemptEvidence({
      simulation: rejectedB.simulation,
      execution: {
        status: "REJECTED",
        hash: rejectedResp.hash,
        errorResultXdr: rejectedResp.errorResultXdr,
        diagnosticEventsXdr: rejectedResp.diagnosticEventsXdr,
        reason: "RPC rejected unsigned interleaver",
      },
    });
    expect(rejectedAttempt.execution.outcome).toMatchObject({
      status: "observed",
      value: { kind: "REJECTED", included: false },
      source: "rpc:sendTransaction",
    });
    expect(rejectedAttempt.execution.txHash).toEqual({
      status: "observed",
      value: rejectedResp.hash,
      source: "rpc:sendTransaction",
    });
    expect(rejectedAttempt.execution.transactionResult).toMatchObject({
      status: "observed",
      value: { transactionResultCode: "txBadAuth" },
    });
    expect(rejectedAttempt.execution.diagnostics.diagnosticEvents.status).toBe("not_applicable");
    expect(rejectedAttempt.ledgerDistance.status).toBe("not_applicable");
    expect(rejectedAttempt.matchedStateChanges.status).toBe("not_applicable");

    const rejectedWithDiag = normalizeExecutionEvidence({
      status: "REJECTED",
      hash: rejectedResp.hash,
      errorResultXdr: rejectedResp.errorResultXdr,
      diagnosticEventsXdr: tmp004.includedFailure.diagnosticEventsXdr,
    });
    expect(rejectedWithDiag.diagnostics.diagnosticEvents.status).toBe("observed");

    for (const [status, input] of [
      ["TIMEOUT", { status: "TIMEOUT", txHash: "a".repeat(64), reason: "Polling timed out" }],
      ["CANCELLED", { status: "CANCELLED", reason: "Local wait stopped" }],
      ["NOT_SUBMITTED", null],
    ] as const) {
      const exec = normalizeExecutionEvidence(input);
      expect(exec.outcome).toMatchObject({ status: "observed", value: { kind: status, included: false } });
      expect(exec.ledger.status).toBe("not_applicable");
      expect(exec.contractEvents.status).toBe("not_applicable");
      expect(exec.returnValue.status).toBe("not_applicable");
    }
  });

  it("handles malformed inputs, unsupported metadata variants, and unsupported protocol versions without throwing", () => {
    const badSimNull = normalizeSimulationEvidence(null);
    expect(badSimNull.outcome.status).toBe("unavailable");
    expect(badSimNull.returnValue.status).toBe("unavailable");

    const badSimFields = normalizeSimulationEvidence({
      latestLedger: -5,
      events: ["not-valid-base64!"],
      stateChanges: [{ type: "updated", key: "bad-key" }],
      results: [{ xdr: "bad-scval" }],
      transactionData: "bad-tx-data",
      minResourceFee: "not-a-number",
    });
    expect(badSimFields.ledger.status).toBe("unavailable");
    expect(badSimFields.diagnosticEvents.status).toBe("unavailable");
    expect(badSimFields.stateChanges.status).toBe("unavailable");
    expect(badSimFields.returnValue.status).toBe("unavailable");
    expect(badSimFields.resources.status).toBe("unavailable");
    expect(badSimFields.minResourceFee.status).toBe("unavailable");

    const badExec = normalizeExecutionEvidence({
      status: "SUCCESS",
      txHash: "",
      ledger: 0,
      resultXdr: "not-valid-xdr",
      resultMetaXdr: "not-valid-meta",
      diagnosticEventsXdr: ["bad-diag"],
    });
    expect(badExec.metadataVariant.status).toBe("unavailable");
    expect(badExec.transactionResult.status).toBe("unavailable");
    expect(badExec.contractEvents.status).toBe("unavailable");
    expect(badExec.diagnostics.diagnosticEvents.status).toBe("unavailable");

    const v3Meta = xdr.TransactionMeta.v3(
      new xdr.TransactionMetaV3({
        ext: xdr.ExtensionPoint.v0(),
        txChangesBefore: [],
        operations: [],
        txChangesAfter: [],
        sorobanMeta: null,
      }),
    ).toXDR("base64");
    const v3Exec = normalizeExecutionEvidence({ status: "SUCCESS", resultMetaXdr: v3Meta });
    expect(v3Exec.metadataVariant).toEqual({
      status: "observed",
      value: "v3",
      source: "xdr:TransactionMeta",
    });
    expect(v3Exec.contractEvents).toMatchObject({
      status: "unavailable",
      reason: expect.stringContaining("v3"),
      source: "xdr:TransactionMeta",
    });

    const wrongProtocolSim = normalizeSimulationEvidence(tmp003.attempts[0]!.simulation, { protocolVersion: 29 });
    const wrongProtocolExec = normalizeExecutionEvidence(tmp003.attempts[0]!.execution, { protocolVersion: 29 });
    expect(wrongProtocolSim.outcome.status).toBe("unavailable");
    expect(wrongProtocolExec.outcome.status).toBe("unavailable");
  });

  it("separates contractData mutations from TTL and account bookkeeping changes and explains missing fields", () => {
    const control = tmp003.attempts[0]!;
    const contractId = tmp003.contract;
    const beforeEntry = makeContractDataEntry(contractId, "counter", 10, 99);
    const afterEntry = makeContractDataEntry(contractId, "counter", 11, 100);
    const newKeyEntry = makeContractDataEntry(contractId, "created_key", 42, 100);
    const removedKey = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: Address.fromString(contractId).toScAddress(),
        key: nativeToScVal("deleted_key", { type: "symbol" }),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
    const ttlKeyHash = Buffer.alloc(32, 7);
    const ttlEntry = new xdr.LedgerEntry({
      lastModifiedLedgerSeq: 100,
      data: xdr.LedgerEntryData.ttl(new xdr.TtlEntry({ keyHash: ttlKeyHash, liveUntilLedgerSeq: 500 })),
      ext: xdr.LedgerEntryExt.v0(),
    });
    const acctKey = Keypair.random().xdrPublicKey();
    const acctBefore = new xdr.LedgerEntry({
      lastModifiedLedgerSeq: 99,
      data: xdr.LedgerEntryData.account(
        new xdr.AccountEntry({
          accountId: acctKey,
          balance: 1000n,
          seqNum: 1n,
          numSubEntries: 0,
          inflationDest: null,
          flags: 0,
          homeDomain: "",
          thresholds: Buffer.from([1, 0, 0, 0]),
          signers: [],
          ext: xdr.AccountEntryExt.v0(),
        }),
      ),
      ext: xdr.LedgerEntryExt.v0(),
    });

    const metaB64 = makeSyntheticV4Meta(
      [
        new xdr.OperationMetaV2({
          ext: xdr.ExtensionPoint.v0(),
          changes: [
            xdr.LedgerEntryChange.ledgerEntryState(beforeEntry),
            xdr.LedgerEntryChange.ledgerEntryUpdated(afterEntry),
            xdr.LedgerEntryChange.ledgerEntryCreated(newKeyEntry),
            xdr.LedgerEntryChange.ledgerEntryRemoved(removedKey),
            xdr.LedgerEntryChange.ledgerEntryCreated(ttlEntry),
          ],
          events: [],
        }),
      ],
      [xdr.LedgerEntryChange.ledgerEntryState(acctBefore)],
    );

    const exec = normalizeExecutionEvidence({ status: "SUCCESS", ledger: 100, resultMetaXdr: metaB64 });
    expect(exec.stateChanges.status).toBe("observed");
    if (exec.stateChanges.status !== "observed") throw new Error("Expected stateChanges");
    expect(exec.stateChanges.value.map((c) => c.kind)).toEqual(["updated", "created", "deleted"]);
    expect(exec.bookkeeping.ttlChanges.status).toBe("observed");
    if (exec.bookkeeping.ttlChanges.status === "observed") {
      expect(exec.bookkeeping.ttlChanges.value).toHaveLength(1);
    }
    expect(exec.bookkeeping.feeAndSequenceChanges.status).toBe("observed");
    if (exec.bookkeeping.feeAndSequenceChanges.status === "observed") {
      expect(exec.bookkeeping.feeAndSequenceChanges.value).toHaveLength(1);
      expect(exec.bookkeeping.feeAndSequenceChanges.value[0]?.kind).toBe("unchanged");
    }

    // Missing field explanation collector covers simulation, execution and derived fields cleanly.
    const partialAttempt: NormalizedAttemptEvidence = normalizeAttemptEvidence({
      simulation: tmp004.readOnlySimulation,
      execution: { status: "SUCCESS", ledger: 100 },
    });
    const explanations = explainMissingEvidence(partialAttempt);
    expect(explanations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "simulation.stateChanges", status: "unavailable", source: "rpc:simulateTransaction" }),
        expect.objectContaining({ path: "execution.metadataVariant", status: "unavailable", source: "rpc:getTransaction" }),
        expect.objectContaining({ path: "matchedStateChanges", status: "unavailable", source: "derived" }),
      ]),
    );
    expect(control.simulation).toBeTruthy();
  });
});
