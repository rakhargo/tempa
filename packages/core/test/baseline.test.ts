import { readFileSync } from "node:fs";
import { Account, Keypair, Transaction, TransactionBuilder, Networks, rpc } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import { parseRuntimeConfig, parseScenario, resolveScenario } from "../src/scenario/schema.js";
import { prepareScenarioBaseline } from "../src/runner/baseline.js";
import { createQuickstartTransport, type BaselineTransport } from "../src/stellar/quickstart-transport.js";
import { verifyFrozenEnvelope } from "../src/stellar/frozen-envelope.js";

const fromRoot = (path: string) => JSON.parse(readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8")) as unknown;
const scenario = parseScenario(fromRoot("fixtures/scenarios/fx-01.json"));
const config = parseRuntimeConfig(fromRoot("fixtures/scenarios/quickstart.runtime.json"));

// Synthetic transport using a real sanitized FX-01 control capture. No live RPC calls.
const capture = fromRoot("fixtures/evidence/TMP-003.json") as {
  contract: string;
  attempts: Array<{ simulation: Omit<rpc.Api.RawSimulateTransactionResponse, "id" | "results"> & { results: Array<{ xdr: string }> } }>;
};
const captured = capture.attempts[0]!.simulation;
const raw: rpc.Api.RawSimulateTransactionResponse = {
  ...captured,
  id: "test",
  results: captured.results.map((result) => ({ xdr: result.xdr, auth: [] })),
};

function setup() {
  const signer = Keypair.random();
  const resolved = resolveScenario(scenario, config, {
    actors: { actorA: signer.publicKey(), actorB: Keypair.random().publicKey() },
    contracts: { "fixture:counter": capture.contract },
  });
  const transport: BaselineTransport = {
    verifyNetwork: vi.fn(async () => ({ rpcVersion: "fixture", coreVersion: "fixture", protocolVersion: 30 })),
    getAccount: vi.fn(async (source: string) => new Account(source, "100")),
    simulate: vi.fn(async () => raw),
  };
  return { signer, resolved, transport };
}

describe("shared baseline preparation", () => {
  it("applies the resolved expiry when building A", async () => {
    const { signer, resolved, transport } = setup();
    const start = Math.floor(Date.now() / 1_000);
    const { frozen } = await prepareScenarioBaseline({
      ...resolved,
      limits: { ...resolved.limits, transactionTimeoutSeconds: 65 },
    }, transport, signer);
    const original = TransactionBuilder.fromXDR(frozen.xdr, Networks.STANDALONE);
    if (!(original instanceof Transaction)) throw new Error("Expected a standard envelope");
    const deadline = Number(original.timeBounds?.maxTime);
    expect(deadline).toBeGreaterThanOrEqual(start + 65);
    expect(deadline).toBeLessThanOrEqual(Math.floor(Date.now() / 1_000) + 65);
    expect(transport.simulate).toHaveBeenCalledOnce();
  });

  it("simulates once, assembles and signs while keeping signed bytes outside the report", async () => {
    const { signer, resolved, transport } = setup();
    const { frozen, report } = await prepareScenarioBaseline(resolved, transport, signer);
    expect(transport.verifyNetwork).toHaveBeenCalledOnce();
    expect(transport.simulate).toHaveBeenCalledOnce();
    verifyFrozenEnvelope(frozen);
    expect(report.original.hash).toBe(frozen.hash);
    expect(report.original.envelopeSha256).toBe(frozen.envelopeSha256);
    expect(report.predictedReturn).toEqual({ status: "observed", value: { type: "u32", value: "11" } });
    expect(report.execution.status).toBe("not_applicable");
    expect(report.assertionStatus).toBe("NOT_EVALUATED");
    const json = JSON.stringify(report);
    expect(json).not.toContain(frozen.xdr);
    expect(json).not.toContain(signer.secret());
    expect(report.baseline.results[0]?.authCount).toBe(0);
  });

  it("preserves missing event and state fields and absent authorization fields", async () => {
    const { signer, resolved, transport } = setup();
    const { events: _events, stateChanges: _stateChanges, ...partial } = raw;
    transport.simulate = vi.fn(async () => ({
      ...partial,
      results: raw.results!.map((result) => ({ xdr: result.xdr })),
    }));
    const { report } = await prepareScenarioBaseline(resolved, transport, signer);
    expect(report.baseline).not.toHaveProperty("events");
    expect(report.baseline).not.toHaveProperty("stateChanges");
    expect(report.baseline.results[0]?.authCount).toBeNull();
  });

  it("stops before simulation when the network or signer is invalid", async () => {
    const { signer, resolved, transport } = setup();
    transport.verifyNetwork = vi.fn(async () => { throw new Error("wrong network"); });
    await expect(prepareScenarioBaseline(resolved, transport, signer)).rejects.toThrow("wrong network");
    await expect(prepareScenarioBaseline(resolved, transport, Keypair.random())).rejects.toThrow("signing identity");
    expect(transport.simulate).not.toHaveBeenCalled();
    expect(() => createQuickstartTransport("https://external.example/rpc")).toThrow("local Quickstart");
  });

  it.each([
    { ...raw, error: "simulation failed" },
    { ...raw, restorePreamble: { minResourceFee: "100", transactionData: raw.transactionData! } },
    { ...raw, results: [{ xdr: raw.results![0]!.xdr, auth: ["unsupported"] }] },
  ])("rejects failed or unsupported simulation responses", async (simulation) => {
    const { signer, resolved, transport } = setup();
    transport.simulate = vi.fn(async () => simulation);
    await expect(prepareScenarioBaseline(resolved, transport, signer)).rejects.toThrow();
    expect(transport.simulate).toHaveBeenCalledOnce();
  });
});
