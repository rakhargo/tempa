import { Networks } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { isTestNetworkPassphrase } from "../src/index.js";

describe("test network passphrases", () => {
  it.each([Networks.STANDALONE, Networks.TESTNET])("accepts %s", (value) => {
    expect(isTestNetworkPassphrase(value)).toBe(true);
  });

  it.each([Networks.PUBLIC, Networks.FUTURENET, "", "unknown", Networks.TESTNET + " "])(
    "rejects %j",
    (value) => {
      expect(isTestNetworkPassphrase(value)).toBe(false);
    },
  );
});
