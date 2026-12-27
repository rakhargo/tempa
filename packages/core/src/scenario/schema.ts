import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import { TempaError } from "../errors.js";
import { argumentSchema, type TypedArgument } from "./values.js";
import { assertionSchema } from "./assertions.js";
import { fixtureInterfaces, fixtureMethodError } from "./fixtures.js";
import { runtimeLimits, type RuntimeLimits } from "./limits.js";

const safeName = (value: string) => !/S[A-Z2-7]{55}/.test(value) &&
  !["__proto__", "prototype", "constructor"].includes(value);
export { u32Schema } from "./values.js";
export type { TypedArgument } from "./values.js";

const reference = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/).refine(safeName, "Use a public reference");
const identityAlias = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/).refine(safeName, "Use a public reference");
const method = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,31}$/).refine(safeName, "Use a public reference");

const invocationSchema = z.strictObject({
  actor: reference,
  contract: reference,
  method,
  args: z.array(argumentSchema).max(16),
}).superRefine((invocation, ctx) => {
  const message = fixtureMethodError(invocation.contract, invocation.method, invocation.args);
  if (message) ctx.addIssue({ code: "custom", message, path: ["method"] });
});

export const scenarioSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: reference,
  network: z.literal("local"),
  original: invocationSchema,
  interleaver: invocationSchema,
  assertions: z.array(assertionSchema).max(64).default([]),
}).superRefine((scenario, context) => {
  if (scenario.original.actor === scenario.interleaver.actor) {
    context.addIssue({ code: "custom", path: ["interleaver", "actor"], message: "Use distinct actors" });
  }
  const ids = new Set<string>();
  for (const assertion of scenario.assertions) {
    if ("contract" in assertion && assertion.contract !== scenario.original.contract) {
      context.addIssue({ code: "custom", path: ["assertions"], message: "Use the original contract reference" });
    }
    if (ids.has(assertion.id)) {
      context.addIssue({ code: "custom", path: ["assertions"], message: "Assertion IDs must be unique" });
      break;
    }
    ids.add(assertion.id);
  }
});

const quickstartUrl = z.string().refine((value) => {
  // The first slice accepts only a direct IPv4 loopback Quickstart endpoint.
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/rpc$/.test(value)) return false;
  const port = Number(value.split(":")[2]?.split("/")[0]);
  return port >= 1 && port <= 65535;
}, "Expected a local Quickstart RPC URL");

// Validate raw record keys first. Record parsers may silently discard __proto__.
const publicReferences = z.unknown().refine(
  (input) => typeof input === "object" && input !== null && !Array.isArray(input) &&
    Object.keys(input).every((key) => reference.safeParse(key).success),
  "Expected public reference names",
);

export const runtimeConfigSchema = z.strictObject({
  schemaVersion: z.literal(1),
  network: z.literal("local"),
  rpcUrl: quickstartUrl,
  limits: runtimeLimits,
  actors: publicReferences.pipe(z.record(reference, z.strictObject({ identity: identityAlias }))),
  contracts: publicReferences.pipe(z.record(reference, z.strictObject({ alias: identityAlias }))),
});

export type InvocationSpec = z.infer<typeof invocationSchema>;
export type ScenarioSpec = z.infer<typeof scenarioSchema>;
export type RuntimeConfig = z.infer<typeof runtimeConfigSchema>;

export interface ResolvedInvocation {
  readonly source: string;
  readonly contractId: string;
  readonly method: string;
  readonly args: readonly TypedArgument[];
}

export interface ResolvedScenario {
  readonly scenario: ScenarioSpec;
  readonly rpcUrl: string;
  readonly limits: RuntimeLimits;
  readonly original: ResolvedInvocation;
  readonly interleaver: ResolvedInvocation;
}

export interface PublicBindings {
  actors: Readonly<Record<string, string>>;
  contracts: Readonly<Record<string, string>>;
}

function parse<T>(schema: z.ZodType<T>, input: unknown, label: string): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    // Report field names and issue codes without including user-provided values.
    const fieldNames = new Set(["schemaVersion", "id", "network", "original", "interleaver", "actor",
      "contract", "method", "args", "type", "value", "assertions", "rpcUrl", "actors", "contracts", "identity", "alias",
      "limits", "rpcTimeoutMs", "transactionTimeoutSeconds", "confirmationTimeoutMs", "topics", "data",
      "key", "durability", "kind", "delta", "before", "after"]);
    const issues = result.error.issues.map((issue) => {
      const path = issue.path.map((part) => typeof part === "number" || fieldNames.has(String(part))
        ? String(part) : "[reference]").join(".") || "root";
      return `${path}: ${issue.code === "custom" ? issue.message : issue.code}`;
    });
    throw new TempaError(`Invalid ${label}: ${issues.join(", ")}`);
  }
  return result.data;
}

export function parseScenario(input: unknown): ScenarioSpec {
  return parse(scenarioSchema, input, "scenario");
}

export function parseRuntimeConfig(input: unknown): RuntimeConfig {
  return parse(runtimeConfigSchema, input, "runtime configuration");
}

export function validateReferences(scenario: ScenarioSpec, config: RuntimeConfig): void {
  for (const invocation of [scenario.original, scenario.interleaver]) {
    if (!Object.hasOwn(config.actors, invocation.actor)) throw new TempaError("Unknown actor reference");
    if (!Object.hasOwn(config.contracts, invocation.contract)) throw new TempaError("Unknown contract reference");
    const alias = config.contracts[invocation.contract]!.alias;
    const expected = fixtureInterfaces[invocation.contract]?.alias;
    if ((invocation.contract.startsWith("fixture:") && expected !== alias) ||
        (Object.hasOwn(fixtureInterfaces, "fixture:" + alias) && invocation.contract !== "fixture:" + alias)) {
      throw new TempaError("Fixture alias does not match the contract reference");
    }
  }
  if (config.actors[scenario.original.actor]!.identity === config.actors[scenario.interleaver.actor]!.identity) {
    throw new TempaError("Actors must use distinct identity aliases");
  }
}

function resolveInvocation(invocation: InvocationSpec, bindings: PublicBindings): ResolvedInvocation {
  const source = Object.hasOwn(bindings.actors, invocation.actor) ? bindings.actors[invocation.actor] : undefined;
  const contractId = Object.hasOwn(bindings.contracts, invocation.contract) ? bindings.contracts[invocation.contract] : undefined;
  if (source === undefined || !StrKey.isValidEd25519PublicKey(source)) throw new TempaError("Invalid resolved actor");
  if (contractId === undefined || !StrKey.isValidContract(contractId)) throw new TempaError("Invalid resolved contract");
  return { source, contractId, method: invocation.method, args: invocation.args };
}

export function resolveScenario(
  scenario: ScenarioSpec,
  config: RuntimeConfig,
  bindings: PublicBindings,
): ResolvedScenario {
  validateReferences(scenario, config);
  const original = resolveInvocation(scenario.original, bindings);
  const interleaver = resolveInvocation(scenario.interleaver, bindings);
  if (original.source === interleaver.source) throw new TempaError("The original and interleaver must use distinct accounts");
  return { scenario, rpcUrl: config.rpcUrl, limits: config.limits, original, interleaver };
}
