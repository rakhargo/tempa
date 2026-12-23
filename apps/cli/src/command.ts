import { parseArgs } from "node:util";
import { TempaError } from "@tempa/core";

export type Command =
  | { kind: "help" }
  | { kind: "validate"; scenarioPath: string; configPath: string }
  | { kind: "simulate"; scenarioPath: string; configPath: string; json: boolean; out?: string };

function readArgs(args: string[]) {
  try {
    return parseArgs({
      args,
      options: {
        config: { type: "string" },
        json: { type: "boolean" },
        out: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    throw new TempaError("Invalid command. Run tempa --help.");
  }
}

export function parseCommand(args: string[]): Command {
  const { values, positionals } = readArgs(args);
  if (values.help || args.length === 0) return { kind: "help" };
  const [command, scenarioPath] = positionals;
  if (!scenarioPath || positionals.length !== 2 || !values.config ||
      (command !== "validate" && command !== "simulate") ||
      (command === "validate" && (values.json || values.out))) {
    throw new TempaError("Invalid command. Run tempa --help.");
  }
  if (command === "validate") return { kind: "validate", scenarioPath, configPath: values.config };
  return {
    kind: "simulate",
    scenarioPath,
    configPath: values.config,
    json: values.json ?? false,
    ...(values.out !== undefined ? { out: values.out } : {}),
  };
}
