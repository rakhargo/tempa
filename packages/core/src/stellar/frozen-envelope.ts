import { createHash } from "node:crypto";
import { Transaction, TransactionBuilder } from "@stellar/stellar-sdk";

/** Keep the signed envelope in memory. Publish only its two hashes. */
export interface FrozenEnvelope {
  readonly xdr: string;
  readonly hash: string;
  readonly envelopeSha256: string;
  readonly networkPassphrase: string;
}

export function envelopeSha256(envelope: string): string {
  return createHash("sha256").update(Buffer.from(envelope, "base64")).digest("hex");
}

export function freezeSignedEnvelope(transaction: Transaction): FrozenEnvelope {
  if (transaction.signatures.length === 0) {
    throw new Error("Cannot freeze an unsigned transaction");
  }
  const xdr = transaction.toXDR();
  return Object.freeze({
    xdr,
    hash: Buffer.from(transaction.hash()).toString("hex"),
    envelopeSha256: envelopeSha256(xdr),
    networkPassphrase: transaction.networkPassphrase,
  });
}

export function verifyFrozenEnvelope(frozen: FrozenEnvelope): void {
  const parsed = TransactionBuilder.fromXDR(frozen.xdr, frozen.networkPassphrase);
  if (!(parsed instanceof Transaction) || parsed.signatures.length === 0) {
    throw new Error("Expected a signed transaction envelope");
  }
  if (
    parsed.toXDR() !== frozen.xdr ||
    Buffer.from(parsed.hash()).toString("hex") !== frozen.hash ||
    envelopeSha256(frozen.xdr) !== frozen.envelopeSha256
  ) {
    throw new Error("Frozen transaction identity changed");
  }
}

/** The interleaver callback must confirm inclusion and the relevant state change. */
export async function submitAfterInterleaver<T>(
  frozen: FrozenEnvelope,
  confirmInterleaver: () => Promise<void>,
  submit: (signedEnvelope: string) => Promise<T>,
): Promise<T> {
  await confirmInterleaver();
  verifyFrozenEnvelope(frozen);
  return submit(frozen.xdr);
}
