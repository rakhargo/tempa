import { rpcTimeoutMs } from "../scenario/limits.js";
import { Networks, rpc } from "@stellar/stellar-sdk";
import { runtimeConfigSchema } from "../scenario/schema.js";
import { TempaError } from "../errors.js";
import type { PreparationTransport } from "./prepare-invocation.js";

export interface BaselineTransport extends PreparationTransport {
  verifyNetwork(): Promise<{
    rpcVersion: string;
    coreVersion: string;
    protocolVersion: number;
  }>;
}

/** A local read and simulation transport for the initial CLI slice. */
export function createQuickstartTransport(rpcUrl: string, requestMs?: number): BaselineTransport {
  const timeout = rpcTimeoutMs.parse(requestMs);
  if (!runtimeConfigSchema.shape.rpcUrl.safeParse(rpcUrl).success) {
    throw new TempaError("Expected a local Quickstart RPC URL");
  }
  const server = new rpc.Server(rpcUrl, { allowHttp: true, timeout });
  return {
    async verifyNetwork() {
      const network = await server.getNetwork();
      const version = await server.getVersionInfo();
      if (network.passphrase !== Networks.STANDALONE ||
          String(network.protocolVersion) !== "30" || version.protocolVersion !== 30) {
        throw new TempaError("Expected Standalone Quickstart on protocol 30");
      }
      return { rpcVersion: version.version, coreVersion: version.captiveCoreVersion, protocolVersion: 30 };
    },
    getAccount: (source) => server.getAccount(source),
    async simulate(transaction) {
      const response = await fetch(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "simulateTransaction",
          params: { transaction: transaction.toXDR() },
        }),
        signal: AbortSignal.timeout(timeout),
        redirect: "error",
      });
      if (!response.ok) throw new TempaError("Simulation RPC request failed");
      const body = await response.json() as { id?: unknown; result?: unknown; error?: unknown };
      if (body.error || typeof body.result !== "object" || body.result === null || body.id !== 1) {
        throw new TempaError("Invalid simulation RPC response");
      }
      // The version-pinned RPC schema is checked by prepareInvocation before assembly.
      return { ...body.result, id: "1" } as rpc.Api.RawSimulateTransactionResponse;
    },
  };
}
