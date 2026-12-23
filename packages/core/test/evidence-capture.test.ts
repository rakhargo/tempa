import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rpc, xdr } from "@stellar/stellar-sdk";

// Recorded Quickstart successes from TMP-003. No signed envelopes are included.
const capture = JSON.parse(readFileSync(new URL("../../../fixtures/evidence/TMP-003.json", import.meta.url), "utf8")) as {
  attempts: Array<{
    mode: string;
    simulation: rpc.Api.RawSimulateTransactionResponse;
    execution: { resultMetaXdr: string };
  }>;
};
const successful = capture.attempts.filter((attempt) => ["control", "interleaved"].includes(attempt.mode));

describe("TMP-004 recorded metadata", () => {
  it.each([["control", 10, 11], ["interleaved", 20, 21]] as const)(
    "decodes %s return, operation event and operation-scoped state",
    (mode, before, after) => {
      const attempt = successful.find((item) => item.mode === mode)!;
      const meta = xdr.TransactionMeta.fromXdr(attempt.execution.resultMetaXdr, "base64");
      expect(meta.type).toBe("v4");
      if (meta.type !== "v4") throw new Error("Expected v4 metadata");
      expect(meta.value.sorobanMeta?.returnValue).toMatchObject({ type: "scvU32", value: after });
      expect(meta.value.operations).toHaveLength(1);
      const op = meta.value.operations[0]!;
      expect(op.events).toHaveLength(1);
      expect(op.events[0]?.type.name).toBe("contract");
      expect(op.events[0]?.body.value.data).toMatchObject({ type: "scvU32", value: after });
      expect(op.changes.map((change) => change.type)).toEqual(["ledgerEntryState", "ledgerEntryUpdated"]);
      const state = op.changes[0]!;
      const updated = op.changes[1]!;
      if (state.type !== "ledgerEntryState" || updated.type !== "ledgerEntryUpdated" ||
          state.value.data.type !== "contractData" || updated.value.data.type !== "contractData") {
        throw new Error("Expected contract data state and update");
      }
      expect(state.value.data.value.val).toMatchObject({ type: "scvU32", value: before });
      expect(updated.value.data.value.val).toMatchObject({ type: "scvU32", value: after });
      const simulationChange = attempt.simulation.stateChanges![0]!;
      const key = xdr.LedgerKey.fromXdr(simulationChange.key, "base64");
      expect(key.type).toBe("contractData");
      if (key.type !== "contractData") throw new Error("Expected contract data key");
      expect(key.value.key.toXDR("base64")).toBe(state.value.data.value.key.toXDR("base64"));
      expect(key.value.contract.toXDR("base64")).toBe(state.value.data.value.contract.toXDR("base64"));
      expect(key.value.durability.name).toBe(state.value.data.value.durability.name);
      expect(meta.value.txChangesBefore.length).toBeGreaterThan(0);
      expect(meta.value.events.length).toBeGreaterThan(0);
      expect(meta.value.diagnosticEvents.length).toBeGreaterThan(0);
    },
  );
});

describe("TMP-004 SDK parsing controls", () => {
  const simulation = successful[0]!.simulation;
  it("decodes observed diagnostic events and a typed ledger key", () => {
    const parsed = rpc.parseRawSimulation({ ...simulation, id: "test" });
    if (!rpc.Api.isSimulationSuccess(parsed)) throw new Error("Expected success");
    expect(parsed.events).toHaveLength(3);
    expect(parsed.stateChanges?.[0]?.key.type).toBe("contractData");
    expect(parsed.result?.retval).toMatchObject({ type: "scvU32", value: 11 });
  });
  it("shows synthetic missing and empty arrays collapse in parsed output", () => {
    const { events: _events, stateChanges: _changes, ...remaining } = simulation;
    const missing = rpc.parseRawSimulation({ ...remaining, id: "missing" });
    const empty = rpc.parseRawSimulation({ ...remaining, id: "empty", events: [], stateChanges: [] });
    expect(missing.events).toEqual([]);
    expect(empty.events).toEqual([]);
    expect(missing).not.toHaveProperty("stateChanges");
    expect(empty).not.toHaveProperty("stateChanges");
    expect(remaining).not.toHaveProperty("events");
    expect(remaining).not.toHaveProperty("stateChanges");
  });
  it("marks a synthetic simulation error without inventing a successful result", () => {
    const failed = rpc.parseRawSimulation({ id: "error", latestLedger: 1, error: "synthetic failure" });
    expect(rpc.Api.isSimulationError(failed)).toBe(true);
    expect(failed).not.toHaveProperty("result");
    expect(failed.events).toEqual([]);
  });
});
