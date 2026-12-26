import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { xdr } from "@stellar/stellar-sdk";
import {
  decodeExecution,
  decodeResourceDiagnostics,
  decodeSimulation,
} from "../src/evidence/decode.js";

const fromRoot = (rel: string): string =>
  readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8");

interface FxCaptureAttempt {
  fixture: "FX-02" | "FX-03";
  mode: "control" | "interleaved" | "rejected_b" | "unconfirmed_b";
  status: "SUCCESS" | "FAILED" | "STOPPED";
  predicted: number;
  simulation: Record<string, unknown>;
  execution?: {
    status: "SUCCESS" | "FAILED";
    ledger: number;
    resultXdr: string;
    resultMetaXdr: string;
  };
}

describe("TMP-012 fixture harness and FX-02/FX-03 captures", () => {
  it("keeps all four Soroban contract crates aligned with DESIGN.md interfaces", () => {
    const expected: Record<string, string[]> = {
      counter: ["pub fn get(", "pub fn set(", "pub fn increment("],
      price: ["pub fn get_price(", "pub fn set_price(", "pub fn quote("],
      gate: ["pub fn is_enabled(", "pub fn set_enabled(", "pub fn execute("],
      resource: ["pub fn get_size(", "pub fn set_size(", "pub fn touch_write(", "pub fn get_head("],
    };
    for (const [name, fns] of Object.entries(expected)) {
      const cargo = fromRoot(`fixtures/contracts/${name}/Cargo.toml`);
      expect(cargo).toContain(`name = "${name}"`);
      expect(cargo).toContain('soroban-sdk = "=30.1.0"');
      const lock = fromRoot(`fixtures/contracts/${name}/Cargo.lock`);
      expect(lock.length).toBeGreaterThan(0);
      const src = fromRoot(`fixtures/contracts/${name}/src/lib.rs`);
      for (const sig of fns) {
        expect(src).toContain(sig);
      }
    }
  });

  it("validates quickstart.sh bash syntax and rejects invalid command arguments without Docker", () => {
    const scriptPath = new URL("../../../fixtures/scripts/quickstart.sh", import.meta.url).pathname;
    execFileSync("bash", ["-n", scriptPath], { encoding: "utf8" });

    for (const args of [[], ["unknown"], ["deploy-all", "extra"], ["reset", "invalid"], ["get", "all"]]) {
      const res = spawnSync("bash", [scriptPath, ...args], { encoding: "utf8" });
      expect(res.status).toBe(2);
    }
  });

  it("decodes sanitized FX-02 and FX-03 Quickstart captures without leaking secrets or signed envelopes", () => {
    const raw = fromRoot("fixtures/evidence/TMP-012.json");
    expect(raw).not.toContain("envelopeXdr");
    expect(raw.match(/(?<![A-Za-z0-9+/=])S[A-Z2-7]{55}(?![A-Za-z0-9+/=])/g)).toBeNull();

    const parsed = JSON.parse(raw) as {
      fx02: { attempts: FxCaptureAttempt[] };
      fx03: { attempts: FxCaptureAttempt[] };
    };
    expect(parsed.fx02.attempts).toHaveLength(4);
    expect(parsed.fx03.attempts).toHaveLength(4);

    const fx02Interleaved = parsed.fx02.attempts.find((a) => a.mode === "interleaved")!;
    const fx02Sim = decodeSimulation(fx02Interleaved.simulation);
    const fx02Exec = decodeExecution(fx02Interleaved.execution!.status, fx02Interleaved.execution!.resultMetaXdr);
    expect(fx02Sim.returnValue.status).toBe("observed");
    expect(fx02Exec.returnValue.status).toBe("observed");
    if (fx02Sim.returnValue.status === "observed" && fx02Exec.returnValue.status === "observed") {
      expect(xdr.ScVal.fromXdr(fx02Sim.returnValue.value.xdr, "base64")).toMatchObject({ type: "scvU32", value: 100 });
      expect(xdr.ScVal.fromXdr(fx02Exec.returnValue.value.xdr, "base64")).toMatchObject({ type: "scvU32", value: 80 });
    }
    expect(fx02Exec.operations.status).toBe("observed");
    if (fx02Exec.operations.status === "observed") {
      expect(fx02Exec.operations.value[0]?.contractEvents).toHaveLength(1);
    }

    const fx03Interleaved = parsed.fx03.attempts.find((a) => a.mode === "interleaved")!;
    const fx03Exec = decodeExecution(fx03Interleaved.execution!.status, fx03Interleaved.execution!.resultMetaXdr);
    const fx03Diag = decodeResourceDiagnostics(
      fx03Interleaved.execution!.status,
      fx03Interleaved.execution!.resultXdr,
      fx03Interleaved.execution!.resultMetaXdr,
    );
    expect(fx03Exec.returnValue.status).toBe("not_applicable");
    expect(fx03Exec.operations).toEqual({ status: "observed", value: [] });
    expect(fx03Diag.attribution).toEqual({
      status: "observed",
      value: {
        kind: "not_resource_related",
        isResourceOrTtl: false,
        detail: "invokeHostFunctionTrapped",
      },
    });
  });
});
