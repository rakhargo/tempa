import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import {
  freezeSignedEnvelope,
  submitAfterInterleaver,
  verifyFrozenEnvelope,
} from "../src/stellar/frozen-envelope.js";

function makeTransaction() {
  const signer = Keypair.random();
  const tx = new TransactionBuilder(new Account(signer.publicKey(), "0"), {
    fee: "100",
    networkPassphrase: Networks.STANDALONE,
  })
    .addOperation(Operation.bumpSequence({ bumpTo: "5" }))
    .setTimeout(120)
    .build();
  return { signer, tx };
}

describe("frozen envelope", () => {
  it("requires a signature and detects signature changes even when the transaction hash matches", () => {
    const { signer, tx } = makeTransaction();
    expect(() => freezeSignedEnvelope(tx)).toThrow("unsigned transaction");
    tx.sign(signer);
    const frozen = freezeSignedEnvelope(tx);
    expect(() => verifyFrozenEnvelope(frozen)).not.toThrow();
    tx.sign(Keypair.random());
    expect(Buffer.from(tx.hash()).toString("hex")).toBe(frozen.hash);
    expect(() => verifyFrozenEnvelope({ ...frozen, xdr: tx.toXDR() })).toThrow("identity changed");
  });

  it("submits the original bytes only after the interleaver resolves", async () => {
    const { signer, tx } = makeTransaction();
    tx.sign(signer);
    const frozen = freezeSignedEnvelope(tx);
    let confirmed = false;
    const submit = vi.fn(async (envelope: string) => {
      expect(confirmed).toBe(true);
      return envelope;
    });
    await expect(
      submitAfterInterleaver(frozen, async () => {
        confirmed = true;
      }, submit),
    ).resolves.toBe(frozen.xdr);
    expect(submit).toHaveBeenCalledExactlyOnceWith(frozen.xdr);
  });

  it.each(["interleaver rejected", "interleaver failed", "interleaver unconfirmed", "state change unconfirmed"])(
    "prevents submission when %s",
    async (reason) => {
      const { signer, tx } = makeTransaction();
      tx.sign(signer);
      const frozen = freezeSignedEnvelope(tx);
      const submit = vi.fn(async () => undefined);
      await expect(
        submitAfterInterleaver(frozen, async () => {
          throw new Error(reason);
        }, submit),
      ).rejects.toThrow(reason);
      expect(submit).not.toHaveBeenCalled();
    },
  );
});
