import { Networks } from "@stellar/stellar-sdk";

/** Checks the configured passphrase only. The runner must also verify the RPC network. */
export function isTestNetworkPassphrase(value: string): boolean {
  return value === Networks.STANDALONE || value === Networks.TESTNET;
}

export {
  parseScenario,
  parseRuntimeConfig,
  validateReferences,
  resolveScenario,
} from "./scenario/schema.js";
export type { ScenarioSpec, RuntimeConfig, PublicBindings, ResolvedScenario } from "./scenario/schema.js";
export { createQuickstartTransport } from "./stellar/quickstart-transport.js";
export { prepareScenarioBaseline } from "./runner/baseline.js";
export type { BaselineReport } from "./runner/baseline.js";
export { TempaError } from "./errors.js";
