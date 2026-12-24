import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { xdr } from "@stellar/stellar-sdk";
import {
  decodeExecution,
  decodePreparedResources,
  decodeResourceDiagnostics,
  decodeTransactionResult,
} from "../src/evidence/decode.js";

interface ResourceCaptureAttempt {
  mode: string;
  status: "SUCCESS" | "FAILED" | "STOPPED";
  predicted: number;
  declaredResources: {
    instructions: string;
    diskReadBytes: number;
    writeBytes: number;
    resourceFee: string;
  };
  simulation: {
    transactionData: string;
    minResourceFee: string;
  };
  execution: null | {
    status: "SUCCESS" | "FAILED";
    ledger: number;
    resultXdr: string;
    resultMetaXdr: string;
  };
}

const loadJson = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/evidence/${name}`, import.meta.url), "utf8")) as T;

const tmp005 = loadJson<{ attempts: ResourceCaptureAttempt[] }>("TMP-005.json");
const tmp004 = loadJson<{ includedFailure: { status: "FAILED"; resultXdr: string; resultMetaXdr: string } }>("TMP-004.json");

const byMode = (mode: string): ResourceCaptureAttempt => {
  const found = tmp005.attempts.find((entry) => entry.mode === mode);
  if (!found) throw new Error(`Missing ${mode} capture`);
  return found;
};

describe("resource-sensitive FX-04 evidence", () => {
  it("decodes exact prepared resource declarations and footprint keys from simulation XDR", () => {
    const control = byMode("control");
    const decoded = decodePreparedResources(control.simulation.transactionData);
    expect(decoded.status).toBe("observed");
    if (decoded.status !== "observed") throw new Error("Expected observed resources");
    expect(decoded.value.instructions).toBe(control.declaredResources.instructions);
    expect(decoded.value.diskReadBytes).toBe(control.declaredResources.diskReadBytes);
    expect(decoded.value.writeBytes).toBe(control.declaredResources.writeBytes);
    expect(decoded.value.resourceFee).toBe(control.declaredResources.resourceFee);
    expect(decoded.value.footprint.readOnly).toHaveLength(2);
    expect(decoded.value.footprint.readWrite).toHaveLength(1);
    expect(decoded.value.footprint.readWrite[0]!.type).toBe("contractData");
  });

  it("confirms control and same-size executions succeed within declared bounds", () => {
    for (const mode of ["control", "same_size"]) {
      const attempt = byMode(mode);
      const exec = attempt.execution!;
      const res = decodeResourceDiagnostics(exec.status, exec.resultXdr, exec.resultMetaXdr);
      expect(res.result.status).toBe("observed");
      expect(res.attribution).toEqual({ status: "not_applicable", reason: "transaction succeeded" });
      if (res.coreMetrics.status !== "observed") throw new Error("Missing core metrics");
      expect(res.coreMetrics.value.ledger_write_byte).toBe(String(attempt.declaredResources.writeBytes));
      expect(BigInt(res.coreMetrics.value.cpu_insn!)).toBeLessThanOrEqual(BigInt(attempt.declaredResources.instructions));
    }
  });

  it("attributes write-bytes exhaustion from real result code and budget diagnostics", () => {
    const attempt = byMode("write_bytes_exceeded");
    const exec = attempt.execution!;
    const res = decodeResourceDiagnostics(exec.status, exec.resultXdr, exec.resultMetaXdr);
    const meta = decodeExecution(exec.status, exec.resultMetaXdr);

    expect(res.result).toMatchObject({
      status: "observed",
      value: {
        transactionResultCode: "txFailed",
        operationResults: {
          status: "observed",
          value: [{ operationType: "invokeHostFunction", code: "invokeHostFunctionResourceLimitExceeded" }],
        },
      },
    });
    expect(res.attribution).toEqual({
      status: "observed",
      value: {
        kind: "write_bytes_exceeded",
        isResourceOrTtl: true,
        detail: "operation byte-write resources exceeds amount specified",
        actual: "1104",
        limit: "112",
      },
    });
    // Contract event emitted inside diagnostic trace was rolled back at commit time.
    expect(meta.operations).toEqual({ status: "observed", value: [] });
  });

  it("attributes instruction budget exhaustion from real result code and budget diagnostics", () => {
    const attempt = byMode("instructions_exceeded");
    const exec = attempt.execution!;
    const res = decodeResourceDiagnostics(exec.status, exec.resultXdr, exec.resultMetaXdr);

    expect(res.attribution).toEqual({
      status: "observed",
      value: {
        kind: "instructions_exceeded",
        isResourceOrTtl: true,
        detail: "operation instructions exceeds amount specified",
        actual: "478563",
        limit: "452936",
      },
    });
  });

  it("does not attribute generic trapped failures or missing evidence to resource limits", () => {
    const trapped = decodeResourceDiagnostics(
      tmp004.includedFailure.status,
      tmp004.includedFailure.resultXdr,
      tmp004.includedFailure.resultMetaXdr,
    );
    expect(trapped.attribution).toEqual({
      status: "observed",
      value: {
        kind: "not_resource_related",
        isResourceOrTtl: false,
        detail: "invokeHostFunctionTrapped",
      },
    });

    expect(decodePreparedResources(undefined).status).toBe("unavailable");
    expect(decodeTransactionResult(undefined).status).toBe("unavailable");
    const missing = decodeResourceDiagnostics("FAILED");
    expect(missing.attribution.status).toBe("unavailable");
    expect(missing.coreMetrics.status).toBe("unavailable");

    const sorobanInvalid = new xdr.TransactionResult({
      feeCharged: 100n,
      result: xdr.TransactionResultResult.txSorobanInvalid(),
      ext: xdr.TransactionResultExt.v0(),
    }).toXDR("base64");
    const invalidAssessment = decodeResourceDiagnostics("FAILED", sorobanInvalid);
    expect(invalidAssessment.result).toMatchObject({
      status: "observed",
      value: {
        transactionResultCode: "txSorobanInvalid",
        operationResults: { status: "not_applicable", reason: "txSorobanInvalid" },
      },
    });
    expect(invalidAssessment.attribution).toEqual({
      status: "observed",
      value: {
        kind: "inconclusive",
        isResourceOrTtl: false,
        detail: "txSorobanInvalid",
      },
    });
  });
});
