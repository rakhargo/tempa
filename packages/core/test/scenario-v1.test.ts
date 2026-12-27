import { readFileSync } from "node:fs";
import { Keypair, StrKey, scValToNative } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  parseRuntimeConfig, parseScenario, resolveScenario, validateReferences,
} from "../src/scenario/schema.js";
import { toInvocationScVal, argumentSchema } from "../src/scenario/values.js";
import { createQuickstartTransport } from "../src/stellar/quickstart-transport.js";

const read = (name: string) => JSON.parse(readFileSync(
  new URL(`../../../fixtures/scenarios/${name}.json`, import.meta.url), "utf8",
));
const config = parseRuntimeConfig(read("quickstart.runtime"));
const counter = parseScenario(read("fx-01"));
const actorA = Keypair.random().publicKey();
const actorB = Keypair.random().publicKey();
const contractId = StrKey.encodeContract(Buffer.alloc(32, 7));
const number = { type: "u32", value: "11" };
const symbol = { type: "symbol", value: "increment" };

describe("v1 shared scenario inputs", () => {
  it.each(["fx-01", "fx-02", "fx-03", "fx-04"])("resolves the %s fixture", (file) => {
    const scenario = parseScenario(read(file));
    const result = resolveScenario(scenario, config, {
      actors: { actorA, actorB },
      contracts: { [scenario.original.contract]: contractId },
    });
    expect(result.original.source).toBe(actorA);
    expect(result.interleaver.source).toBe(actorB);
    expect(result.original.contractId).toBe(contractId);
  });

  it.each([
    ["fx-01", "set", "4294967296"], ["fx-02", "quote", "1"], ["fx-03", "set_enabled", "2"],
    ["fx-04", "set_size", "65537"], ["fx-01", "not_exported", "1"],
  ])("rejects unsupported %s call %s(%s)", (file, method, value) => {
    const s = parseScenario(read(file));
    expect(() => parseScenario({ ...s, interleaver: { ...s.interleaver, method, args: [{ type: "u32", value }] } })).toThrow();
  });

  it("rejects a missing argument and an invalid fixture mapping", () => {
    expect(() => parseScenario({ ...counter, interleaver: { ...counter.interleaver, args: [] } })).toThrow();
    expect(() => validateReferences(counter, { ...config, contracts: { "fixture:counter": { alias: "price" } } })).toThrow("Fixture alias");
  });

  it("accepts report-only input and all assertion declarations without evaluating them", () => {
    const { assertions, ...reportOnly } = counter;
    expect(parseScenario(reportOnly).assertions).toEqual([]);
    const declared = [
      ...assertions,
      { id: "max", type: "maxReturn", value: number },
      { id: "drift", type: "maxReturnDrift", value: number },
      { id: "event", type: "requireEvent", contract: "fixture:counter", topics: [symbol], data: number },
      { id: "absent", type: "forbidEvent", contract: "fixture:counter", topics: [symbol] },
      { id: "state", type: "expectedStateChange", contract: "fixture:counter",
        key: { type: "symbol", value: "counter" }, durability: "persistent",
        kind: "updated", before: { type: "u32", value: "10" }, after: number, delta: "1" },
    ];
    expect(parseScenario({ ...counter, assertions: declared }).assertions).toEqual(declared);
  });

  it.each([
    { type: "expectedOutcome", value: "TIMEOUT" },
    { type: "minReturn", value: { type: "bool", value: true } },
    { type: "maxReturnDrift", value: { type: "i64", value: "-1" } },
    { type: "requireEvent", contract: "unknown", topics: [] },
    { type: "forbidEvent", contract: "fixture:counter", topics: Array(5).fill(symbol) },
    { type: "expectedStateChange", contract: "fixture:counter", key: symbol, durability: "persistent", kind: "deleted", after: number },
    { type: "expectedStateChange", contract: "fixture:counter", key: symbol, durability: "persistent", kind: "updated", delta: "1.5" },
    { type: "expectedOutcome", value: "SUCCESS", execute: "arbitrary" },
  ])("rejects malformed assertion declarations", (rule) => {
    expect(() => parseScenario({ ...counter, assertions: [{ id: "rule", ...rule }] })).toThrow("Invalid scenario");
  });

  it("rejects signing material in aliases, references and undeclared fields without echoing it", () => {
    const secret = Keypair.random().secret();
    const inputs = [
      { ...config, actors: { actorA: { identity: secret } } },
      { ...config, contracts: { "fixture:counter": { alias: secret } } },
      { ...config, actors: { [secret]: { identity: "actor-a" } } },
      { ...config, command: secret },
    ];
    for (const input of inputs) {
      expect(() => parseRuntimeConfig(input)).toThrow("Invalid runtime configuration");
      expect(() => parseRuntimeConfig(input)).not.toThrow(secret);
    }
    expect(() => parseScenario({ ...counter, original: { ...counter.original, actor: secret } })).toThrow("Invalid scenario");
  });
});

describe("v1 SDK argument encoding", () => {
  it.each([
    ["u32", 32], ["i32", 32], ["i64", 64], ["u64", 64], ["i128", 128], ["u128", 128],
  ] as const)("encodes exact %s endpoints", (type, width) => {
    const signed = type.startsWith("i");
    const limit = 1n << BigInt(signed ? width - 1 : width);
    const min = signed ? -limit : 0n;
    for (const n of [min, limit - 1n]) {
      const value = argumentSchema.parse({ type, value: n.toString() });
      expect(BigInt(scValToNative(toInvocationScVal(value)))).toBe(n);
    }
    for (const n of [min - 1n, limit]) {
      expect(argumentSchema.safeParse({ type, value: n.toString() }).success).toBe(false);
    }
  });
  it("round-trips typed bool, symbol, string and public address arguments", () => {
    for (const arg of [
      { type: "bool", value: false }, symbol, { type: "string", value: "12" },
      { type: "address", value: actorA }, { type: "address", value: contractId },
    ]) {
      const normalized = argumentSchema.parse(arg);
      expect(scValToNative(toInvocationScVal(normalized))).toBe(arg.value);
    }
  });
  it.each([
    { type: "u64", value: 99 }, { type: "i64", value: "-0" }, { type: "u128", value: "1e3" },
    { type: "i32", value: "+1" }, { type: "bool", value: "false" }, { type: "symbol", value: "a/b" },
    { type: "symbol", value: "a".repeat(33) }, { type: "string", value: "😀".repeat(257) },
    { type: "string", value: "\ud800" }, { type: "address", value: Keypair.random().secret() },
    { type: "raw", value: "unsupported" },
  ])("rejects non-canonical and unsupported arguments", (arg) => {
    expect(argumentSchema.safeParse(arg).success).toBe(false);
  });
});

describe("local runtime limits", () => {
  it("rejects prototype keys even when the record parser would omit them", () => {
    const actors = JSON.parse('{"__proto__":{"identity":"actor-a"}}') as unknown;
    expect(() => parseRuntimeConfig({ ...config, actors })).toThrow("Invalid runtime configuration");
  });

  it("validates custom aliases without allowing reserved fixture alias substitution", () => {
    const custom = parseScenario({ ...counter,
      original: { ...counter.original, contract: "custom", method: "swap", args: [symbol, number] },
      assertions: [],
    });
    expect(() => validateReferences(custom, { ...config, contracts: { ...config.contracts, custom: { alias: "custom" } } })).not.toThrow();
    expect(() => validateReferences(custom, { ...config, contracts: { ...config.contracts, custom: { alias: "gate" } } })).toThrow("Fixture alias");
  });

  it("rejects two references to one CLI identity before invoking the CLI", () => {
    const bad = parseRuntimeConfig({ ...config, actors: { actorA: { identity: "shared" }, actorB: { identity: "shared" } } });
    expect(() => validateReferences(counter, bad)).toThrow("distinct identity");
  });

  it("rejects unsupported fields, oversized lists and nonpublic string arguments", () => {
    for (const input of [
      { ...counter, original: { ...counter.original, args: [], scripts: [] } },
      { ...counter, schemaVersion: "1" },
      { ...counter, interleaver: { ...counter.interleaver, contract: "fixture:not_known" } },
      { ...counter, assertions: Array.from({ length: 65 }, (_, i) => ({ ...counter.assertions[0], id: String(i) })) },
      { ...counter, original: { ...counter.original, contract: "custom", args: Array(17).fill(number) } },
      { ...counter, original: { ...counter.original, contract: "custom", args: [{ type: "string", value: Keypair.random().secret() }] } },
    ]) expect(() => parseScenario(input)).toThrow("Invalid scenario");
  });

  it("checks exact before and after arithmetic without coercing invalid input", () => {
    const withDelta = (delta: string) => ({ ...counter, assertions: [
      { id: "counter-update", type: "expectedStateChange", contract: "fixture:counter", key: symbol,
        durability: "persistent", kind: "updated", before: { type: "u32", value: "10" }, after: number, delta },
    ] });
    expect(() => parseScenario(withDelta("1"))).not.toThrow();
    for (const v of ["-0", "1.5", "2", "9".repeat(400), (1n << 128n).toString()]) {
      expect(() => parseScenario(withDelta(v))).toThrow("Invalid scenario");
    }
  });

  it("fills the original defaults when the runtime omits limits", () => {
    const { limits, ...legacy } = config;
    expect(parseRuntimeConfig(legacy).limits).toEqual(limits);
    expect(parseRuntimeConfig({ ...legacy, limits: { rpcTimeoutMs: 1000 } }).limits).toEqual({ ...limits, rpcTimeoutMs: 1000 });
  });
  it.each([
    { rpcTimeoutMs: 999 }, { rpcTimeoutMs: 30_001 }, { rpcTimeoutMs: 1000.1 },
    { transactionTimeoutSeconds: 0 }, { transactionTimeoutSeconds: 301 },
    { confirmationTimeoutMs: 120_001 }, { confirmationTimeoutMs: "10" }, { retries: 5 },
  ])("rejects invalid limits", (limits) => {
    expect(() => parseRuntimeConfig({ ...config, limits })).toThrow("Invalid runtime configuration");
  });
  it("bounds direct transport calls", () => {
    expect(() => createQuickstartTransport(config.rpcUrl, 0)).toThrow();
  });
});
