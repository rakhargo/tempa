import { toInvocationScVal } from "../scenario/values.js";
import { transactionTimeoutSeconds } from "../scenario/limits.js";
import {
  Account,
  BASE_FEE,
  Contract,
  Networks,
  Transaction,
  TransactionBuilder,
  rpc,
} from "@stellar/stellar-sdk";
import type { ResolvedInvocation } from "../scenario/schema.js";
import { TempaError } from "../errors.js";

export interface PreparationTransport {
  getAccount(source: string): Promise<Account>;
  simulate(transaction: Transaction): Promise<rpc.Api.RawSimulateTransactionResponse>;
}

export interface CapturedSimulation {
  latestLedger: number;
  transactionData: string;
  minResourceFee: string;
  results: Array<{ xdr: string; authCount: number | null }>;
  events?: string[];
  stateChanges?: NonNullable<rpc.Api.RawSimulateTransactionResponse["stateChanges"]>;
}

/** Prepare a single invocation from one explicit simulation response. */
export async function prepareInvocation(
  invocation: ResolvedInvocation,
  transport: PreparationTransport,
  timeoutSeconds?: number,
): Promise<{ assembled: Transaction; baseline: CapturedSimulation }> {
  const timeout = transactionTimeoutSeconds.parse(timeoutSeconds);
  const account = await transport.getAccount(invocation.source);
  if (account.accountId() !== invocation.source) throw new TempaError("RPC account identity does not match the invocation");
  const raw = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.STANDALONE })
    .addOperation(new Contract(invocation.contractId).call(
      invocation.method,
      ...invocation.args.map(toInvocationScVal),
    ))
    .setTimeout(timeout)
    .build();
  const simulation = await transport.simulate(raw);
  if (simulation.error) throw new TempaError("Invocation simulation failed");
  if (simulation.restorePreamble) throw new TempaError("Restoration is outside the initial fixture scope");
  const result = simulation.results?.[0];
  if (!Array.isArray(simulation.results) || simulation.results.length !== 1 ||
      typeof result?.xdr !== "string" || !result.xdr ||
      typeof simulation.transactionData !== "string" || !simulation.transactionData ||
      typeof simulation.minResourceFee !== "string" || !/^\d+$/.test(simulation.minResourceFee) ||
      !Number.isSafeInteger(simulation.latestLedger) || simulation.latestLedger < 1) {
    throw new TempaError("Simulation did not return a usable invocation baseline");
  }
  if (result.auth !== undefined && (!Array.isArray(result.auth) || result.auth.length > 0)) {
    throw new TempaError("Authorization entries are outside the initial fixture scope");
  }
  if ((simulation.events !== undefined && (!Array.isArray(simulation.events) ||
      !simulation.events.every((event) => typeof event === "string"))) ||
      (simulation.stateChanges !== undefined && !Array.isArray(simulation.stateChanges))) {
    throw new TempaError("Simulation evidence fields have an invalid format");
  }
  const assembled = rpc.assembleTransaction(raw, simulation).build();
  return {
    assembled,
    baseline: {
      latestLedger: simulation.latestLedger,
      transactionData: simulation.transactionData,
      minResourceFee: simulation.minResourceFee,
      results: [{ xdr: result.xdr, authCount: result.auth === undefined ? null : result.auth.length }],
      ...(simulation.events !== undefined ? { events: simulation.events } : {}),
      ...(simulation.stateChanges !== undefined ? { stateChanges: simulation.stateChanges } : {}),
    },
  };
}
