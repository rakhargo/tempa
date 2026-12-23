import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { parseRuntimeConfig, parseScenario, resolveScenario, validateReferences } from "../src/scenario/schema.js";

const scenario = parseScenario(JSON.parse(readFileSync(new URL("../../../fixtures/scenarios/fx-01.json", import.meta.url), "utf8")));
const config = parseRuntimeConfig(JSON.parse(readFileSync(new URL("../../../fixtures/scenarios/quickstart.runtime.json", import.meta.url), "utf8")));
const contract = "CDE7OIK63QDTDEG232NGBQNDX3AINS2YDYG42AA6WECA4JH3S4YW5LLR";
const a = Keypair.random().publicKey();
const b = Keypair.random().publicKey();

function withArg(value: unknown) {
  return { ...scenario, interleaver: { ...scenario.interleaver, args: [{ type: "u32", value }] } };
}

describe("draft scenario schema", () => {
  it("loads the example and resolves non-secret public identities", () => {
    const resolved = resolveScenario(scenario, config, {
      actors: { actorA: a, actorB: b },
      contracts: { "fixture:counter": contract },
    });
    expect(resolved.original).toMatchObject({ source: a, contractId: contract, method: "increment" });
    expect(resolved.interleaver).toMatchObject({ source: b, method: "set", args: [{ type: "u32", value: "20" }] });
  });

  it.each(["0", "4294967295"])("accepts exact u32 argument %s", (value) => {
    expect(parseScenario(withArg(value)).interleaver.args[0]?.value).toBe(value);
  });

  it.each(["-1", "4294967296", "1.5", "01", "1e3", "oops", 20, null])("rejects invalid u32 argument %j", (value) => {
    expect(() => parseScenario(withArg(value))).toThrow("Invalid scenario");
  });

  it("rejects unsupported versions, networks, types and secret fields", () => {
    expect(() => parseScenario({ ...scenario, schemaVersion: 2 })).toThrow("Invalid scenario");
    expect(() => parseScenario({ ...scenario, network: "mainnet" })).toThrow("Invalid scenario");
    expect(() => parseScenario({ ...scenario, original: { ...scenario.original, secret: "example" } })).toThrow("Invalid scenario");
    expect(() => parseScenario({ ...scenario, interleaver: { ...scenario.interleaver, args: [{ type: "i128", value: "20" }] } })).toThrow("Invalid scenario");
    expect(() => parseScenario({ ...scenario, assertions: [...scenario.assertions, scenario.assertions[0]] })).toThrow("Invalid scenario");
  });

  it("rejects absent references and identical actors after resolution", () => {
    expect(() => parseScenario({ ...scenario, interleaver: { ...scenario.interleaver, actor: scenario.original.actor } })).toThrow("distinct actors");
    expect(() => validateReferences({ ...scenario, original: { ...scenario.original, actor: "missing" } }, config)).toThrow("Unknown actor");
    expect(() => validateReferences({ ...scenario, original: { ...scenario.original, contract: "missing" } }, config)).toThrow("Unknown contract");
    expect(() => resolveScenario(scenario, config, {
      actors: { actorA: a, actorB: a },
      contracts: { "fixture:counter": contract },
    })).toThrow("distinct accounts");
  });
});

describe("runtime configuration", () => {
  it.each([
    "https://stellar-rpc.example/rpc",
    "http://localhost:8000/rpc",
    "http://127.0.0.1:70000/rpc",
    "http://127.0.0.1:0/rpc",
    "http://127.0.0.1:8000/rpc?target=mainnet",
    "http://127.0.0.1:8000@external.example/rpc",
  ])("rejects unsupported RPC URL %s", (rpcUrl) => {
    expect(() => parseRuntimeConfig({ ...config, rpcUrl })).toThrow("Invalid runtime configuration");
  });

  it("rejects injected aliases and signing material in config", () => {
    expect(() => parseRuntimeConfig({ ...config, actors: { actorA: { identity: "../../other" } } })).toThrow("Invalid runtime configuration");
    expect(() => parseRuntimeConfig({ ...config, actors: { actorA: { identity: "actor-a", secret: "example" } } })).toThrow("Invalid runtime configuration");
  });
});
