import { describe, expect, it } from "vitest";
import { parseCommand } from "../src/command.js";

describe("foundation CLI commands", () => {
  it("selects help when requested", () => {
    expect(parseCommand(["--help"])).toEqual({ kind: "help" });
    expect(parseCommand([])).toEqual({ kind: "help" });
  });

  it("keeps simulation output options explicit", () => {
    expect(parseCommand(["simulate", "scenario.json", "--config", "runtime.json", "--json", "--out", "report.json"])).toEqual({
      kind: "simulate", scenarioPath: "scenario.json", configPath: "runtime.json", json: true, out: "report.json",
    });
  });

  it.each([
    ["simulate"],
    ["run", "scenario.json", "--config", "runtime.json"],
    ["validate", "scenario.json", "--config", "runtime.json", "--json"],
    ["simulate", "scenario.json", "--config", "runtime.json", "--submit"],
  ])("rejects an invalid command", (...args) => {
    expect(() => parseCommand(args)).toThrow("Invalid command");
  });
});
