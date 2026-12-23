import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { TempaError } from "@tempa/core";
import type { PublicBindings, RuntimeConfig, ScenarioSpec } from "@tempa/core";

function stellar(config: RuntimeConfig, args: string[]): string {
  const configDir = resolve(".secrets/quickstart");
  try {
    return execFileSync("stellar", ["--quiet", "--no-cache", "--config-dir", configDir, ...args], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        HOME: configDir,
        STELLAR_RPC_URL: config.rpcUrl,
        STELLAR_NETWORK_PASSPHRASE: Networks.STANDALONE,
      },
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    throw new TempaError("Could not resolve a local fixture alias. Verify Quickstart setup and Stellar CLI 30.0.1.");
  }
}

export function loadBindings(scenario: ScenarioSpec, config: RuntimeConfig): PublicBindings {
  const actors: Record<string, string> = Object.create(null) as Record<string, string>;
  const contracts: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const invocation of [scenario.original, scenario.interleaver]) {
    const actor = config.actors[invocation.actor];
    const contract = config.contracts[invocation.contract];
    if (!actor || !contract) throw new TempaError("Missing actor or contract reference");
    if (!Object.hasOwn(actors, invocation.actor)) {
      actors[invocation.actor] = stellar(config, ["keys", "address", actor.identity]);
    }
    if (!Object.hasOwn(contracts, invocation.contract)) {
      contracts[invocation.contract] = stellar(config, [
        "contract", "alias", "show", contract.alias,
        "--rpc-url", config.rpcUrl, "--network-passphrase", Networks.STANDALONE,
      ]);
    }
  }
  return { actors, contracts };
}

export function loadOriginalSigner(scenario: ScenarioSpec, config: RuntimeConfig): Keypair {
  const actor = config.actors[scenario.original.actor];
  if (!actor) throw new TempaError("Missing original actor reference");
  // The output remains in process memory. Do not report the command output or a parsing error.
  try {
    return Keypair.fromSecret(stellar(config, ["keys", "secret", actor.identity]));
  } catch {
    throw new TempaError("Could not load the local original signer");
  }
}
