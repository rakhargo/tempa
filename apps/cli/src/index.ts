import { readFile, writeFile } from "node:fs/promises";
import {
  TempaError,
  createQuickstartTransport,
  parseRuntimeConfig,
  parseScenario,
  prepareScenarioBaseline,
  resolveScenario,
  validateReferences,
} from "@tempa/core";
import type { BaselineReport } from "@tempa/core";
import { loadBindings, loadOriginalSigner } from "./local-bindings.js";
import { parseCommand } from "./command.js";

const help = [
  "Tempa foundation CLI",
  "",
  "  tempa validate <scenario.json> --config <runtime.json>",
  "  tempa simulate <scenario.json> --config <runtime.json> [--json] [--out <report.json>]",
  "",
  "The simulate command prepares a baseline for local Quickstart.",
  "It does not submit transactions or evaluate assertions.",
].join("\n");

async function readJson(path: string, label: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch {
    throw new TempaError(`Could not read ${label} JSON`);
  }
}

function humanReport(report: BaselineReport): string {
  const value = report.predictedReturn;
  const predicted = value.status === "observed" ? `${value.value.value} (${value.value.type})` : value.reason;
  return [
    `Scenario: ${report.scenarioId}`,
    "Status: BASELINE_READY",
    `Protocol: ${report.runtime.protocolVersion}`,
    `Simulation ledger: ${report.baseline.latestLedger}`,
    `Prepared transaction hash: ${report.original.hash}`,
    `Signed envelope SHA-256: ${report.original.envelopeSha256}`,
    `Predicted return: ${predicted}`,
    `Simulated state changes: ${report.baseline.stateChanges?.length ?? "unavailable"}`,
    `Simulation diagnostic events: ${report.baseline.events?.length ?? "unavailable"}`,
    "Execution: not performed",
    "Assertions: NOT_EVALUATED",
  ].join("\n");
}

async function main(): Promise<void> {
  const command = parseCommand(process.argv.slice(2));
  if (command.kind === "help") {
    console.log(help);
    return;
  }
  const scenario = parseScenario(await readJson(command.scenarioPath, "scenario"));
  const config = parseRuntimeConfig(await readJson(command.configPath, "runtime configuration"));
  validateReferences(scenario, config);
  const resolved = resolveScenario(scenario, config, loadBindings(scenario, config));
  if (command.kind === "validate") {
    console.log(`Validated scenario ${scenario.id} with distinct local actor references.`);
    return;
  }
  const transport = createQuickstartTransport(resolved.rpcUrl, resolved.limits.rpcTimeoutMs);
  const signer = loadOriginalSigner(scenario, config);
  const { report } = await prepareScenarioBaseline(resolved, transport, signer);
  const serialized = JSON.stringify(report, null, 2) + "\n";
  if (command.out) {
    try {
      await writeFile(command.out, serialized, { mode: 0o600 });
    } catch {
      throw new TempaError("Could not write the baseline report");
    }
  }
  if (command.json) process.stdout.write(serialized);
  else console.log(humanReport(report));
}

main().catch((error: unknown) => {
  // SDK/network errors may carry request data. Print only known local validation and workflow errors.
  console.error(error instanceof TempaError ? error.message : "Baseline command failed. Check the arguments and local Quickstart service.");
  process.exitCode = 2;
});
