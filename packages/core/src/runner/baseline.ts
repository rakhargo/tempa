import { Keypair, xdr } from "@stellar/stellar-sdk";
import { TempaError } from "../errors.js";
import type { ResolvedScenario } from "../scenario/schema.js";
import { freezeSignedEnvelope } from "../stellar/frozen-envelope.js";
import type { FrozenEnvelope } from "../stellar/frozen-envelope.js";
import { prepareInvocation } from "../stellar/prepare-invocation.js";
import type { CapturedSimulation } from "../stellar/prepare-invocation.js";
import type { BaselineTransport } from "../stellar/quickstart-transport.js";

export type Evidence<T> =
  | { status: "observed"; value: T }
  | { status: "unavailable"; reason: string }
  | { status: "not_applicable"; reason: string };

export interface BaselineReport {
  schemaVersion: 1;
  scenarioSchemaVersion: 1;
  scenarioId: string;
  status: "baseline_ready";
  runtime: { network: "local"; rpcVersion: string; coreVersion: string; protocolVersion: number };
  original: { source: string; contractId: string; hash: string; envelopeSha256: string };
  baseline: CapturedSimulation;
  predictedReturn: Evidence<{ type: "u32"; value: string }>;
  execution: Evidence<never>;
  assertionStatus: "NOT_EVALUATED";
}

/** The frozen signed envelope is internal. Only report may be exported. */
export interface PreparedBaseline {
  frozen: FrozenEnvelope;
  report: BaselineReport;
}

export async function prepareScenarioBaseline(
  resolved: ResolvedScenario,
  transport: BaselineTransport,
  signer: Keypair,
): Promise<PreparedBaseline> {
  if (signer.publicKey() !== resolved.original.source) throw new TempaError("Original signing identity does not match the resolved actor");
  if (resolved.original.source === resolved.interleaver.source) throw new TempaError("Actors must use distinct accounts");
  const version = await transport.verifyNetwork();
  const { assembled, baseline } = await prepareInvocation(resolved.original, transport, resolved.limits.transactionTimeoutSeconds);
  const result = baseline.results[0];
  if (!result) throw new TempaError("Invocation did not provide a return value");
  const predicted = xdr.ScVal.fromXdr(result.xdr, "base64");
  const predictedReturn: BaselineReport["predictedReturn"] = predicted.type === "scvU32"
    ? { status: "observed", value: { type: "u32", value: String(predicted.value) } }
    : { status: "unavailable", reason: "Return type is outside the initial u32 decoder" };
  assembled.sign(signer);
  const frozen = freezeSignedEnvelope(assembled);
  return {
    frozen,
    report: {
      schemaVersion: 1,
      scenarioSchemaVersion: resolved.scenario.schemaVersion,
      scenarioId: resolved.scenario.id,
      status: "baseline_ready",
      runtime: { network: "local", ...version },
      original: {
        source: resolved.original.source,
        contractId: resolved.original.contractId,
        hash: frozen.hash,
        envelopeSha256: frozen.envelopeSha256,
      },
      baseline,
      predictedReturn,
      execution: { status: "not_applicable", reason: "Baseline preparation only" },
      assertionStatus: "NOT_EVALUATED",
    },
  };
}
