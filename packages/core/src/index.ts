import { Networks } from "@stellar/stellar-sdk";

/** Checks the configured passphrase only. The runner must also verify the RPC network. */
export function isTestNetworkPassphrase(value: string): boolean {
  return value === Networks.STANDALONE || value === Networks.TESTNET;
}
