import {readFileSync} from "node:fs";
import {describe, expect, it} from "vitest";
import {xdr} from "@stellar/stellar-sdk";
import {decodeExecution, fieldPresence} from "../src/evidence/decode.js";

const file = (name: string) => JSON.parse(readFileSync(new URL(`../../../fixtures/evidence/${name}`, import.meta.url), "utf8")) as unknown;
const successes = file("TMP-003.json") as {attempts: Array<{execution?: {status: "SUCCESS"; resultMetaXdr: string}}>};
const failure = file("TMP-004.json") as {includedFailure: {status: "FAILED"; resultMetaXdr: string}; failedSimulation: {error: string}; readOnlySimulation: Record<string, unknown>};

describe("provisional execution evidence", () => {
  it("decodes an observed u32 return and separates operation events from transaction events", () => {
    const success = successes.attempts[0]!.execution!;
    const decoded = decodeExecution(success.status, success.resultMetaXdr);
    expect(decoded.metadataVariant).toEqual({status:"observed", value:"v4"});
    if (decoded.returnValue.status !== "observed" || decoded.operations.status !== "observed" || decoded.transactionEvents.status !== "observed") throw new Error("Missing evidence");
    expect(xdr.ScVal.fromXdr(decoded.returnValue.value.xdr, "base64")).toMatchObject({type:"scvU32", value:11});
    expect(decoded.operations.value[0]!.contractEvents).toHaveLength(1);
    expect(decoded.operations.value[0]!.changes).toHaveLength(2);
    expect(decoded.transactionEvents.value).toHaveLength(2);
  });
  it("recognizes a real included failure without fabricating a return", () => {
    const result = decodeExecution(failure.includedFailure.status, failure.includedFailure.resultMetaXdr);
    expect(result.metadataVariant).toEqual({status:"observed",value:"v4"});
    expect(result.returnValue.status).toBe("not_applicable");
    expect(result.operations).toEqual({status:"observed",value:[]});
    expect(result.diagnostics.status).toBe("observed");
    expect(failure.failedSimulation.error).toContain("HostError");
  });
  it("distinguishes missing metadata, observed empty and missing fields", () => {
    expect(decodeExecution("SUCCESS").operations.status).toBe("unavailable");
    expect(fieldPresence({events:[]}, "events", value => value)).toEqual({status:"observed",value:[]});
    expect(fieldPresence({}, "events", value => value).status).toBe("unavailable");
    expect(Object.hasOwn(failure.readOnlySimulation,"stateChanges")).toBe(false);
  });
});

import {decodeSimulation} from "../src/evidence/decode.js";
describe("provisional simulation evidence", () => {
  it("preserves typed ledger keys and exact XDR from the recorded control", () => {
    const capture = file("TMP-003.json") as {attempts: Array<{simulation: Record<string,unknown>}>};
    const input = capture.attempts[0]!.simulation;
    const result = decodeSimulation(input);
    expect(result.stateChanges.status).toBe("observed");
    if (result.stateChanges.status !== "observed") throw new Error("Missing state changes");
    const change = result.stateChanges.value[0]!;
    expect(change.key.type).toBe("contractData");
    const key = xdr.LedgerKey.fromXdr(change.key.xdr,"base64");
    expect(key.type).toBe("contractData");
    expect(change.before.status).toBe("observed");
    expect(change.after.status).toBe("observed");
    expect(result.returnValue).toMatchObject({status:"observed",value:{type:"scvU32"}});
  });
  it("distinguishes real read-only, real failed and synthetic empty responses", () => {
    const read = decodeSimulation(failure.readOnlySimulation);
    expect(read.stateChanges.status).toBe("unavailable");
    if (read.events.status !== "observed") throw new Error("Missing events");
    expect(read.events.value.every(event => event.type === "diagnostic")).toBe(true);
    const failed = decodeSimulation(failure.failedSimulation);
    expect(failed.returnValue.status).toBe("not_applicable");
    expect(decodeSimulation({events:[],stateChanges:[]}).stateChanges).toEqual({status:"observed",value:[]});
    expect(decodeSimulation({}).stateChanges.status).toBe("unavailable");
    expect(() => decodeSimulation({events:null})).toThrow();
  });
});
