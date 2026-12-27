import { StrKey, nativeToScVal, type xdr } from "@stellar/stellar-sdk";
import { z } from "zod";

// Reject numbers before any Number conversion. Bound the string before BigInt parsing.
function integer<T extends string>(type: T, width: number, signed: boolean) {
  const max = 1n << BigInt(signed ? width - 1 : width);
  const min = signed ? -max : 0n;
  return z.strictObject({
    type: z.literal(type),
    value: z.string().refine((v) => {
      if (v.length > 40 || !/^(?:0|-?[1-9][0-9]*)$/.test(v)) return false;
      const n = BigInt(v);
      return n >= min && n < max;
    }, "Expected a canonical decimal string in range"),
  });
}

export const u32Schema = integer("u32", 32, false);
export const integerSchema = z.discriminatedUnion("type", [
  u32Schema, integer("i32", 32, true), integer("i64", 64, true), integer("u64", 64, false),
  integer("i128", 128, true), integer("u128", 128, false),
]);
export const symbolSchema = z.strictObject({
  type: z.literal("symbol"),
  value: z.string().regex(/^[a-zA-Z0-9_]{1,32}$/),
});
export const argumentSchema = z.discriminatedUnion("type", [
  integerSchema, symbolSchema,
  z.strictObject({ type: z.literal("bool"), value: z.boolean() }),
  z.strictObject({ type: z.literal("string"), value: z.string().refine(
    (s) => !/\p{Surrogate}/u.test(s) && Buffer.byteLength(s) <= 1024 && !/S[A-Z2-7]{55}/.test(s), "Expected a public string up to 1024 UTF-8 bytes",
  ) }),
  z.strictObject({ type: z.literal("address"), value: z.string().refine(
    (s) => StrKey.isValidEd25519PublicKey(s) || StrKey.isValidContract(s), "Expected a public G or C address",
  ) }),
]);
export type TypedArgument = z.infer<typeof argumentSchema>;
export type TypedInteger = z.infer<typeof integerSchema>;

/** Encode an input for the SDK without routing wide values through JS Number. */
export function toInvocationScVal(input: TypedArgument): xdr.ScVal {
  const arg = argumentSchema.parse(input);
  switch (arg.type) {
    case "u32":
    case "i32":
      return nativeToScVal(Number(arg.value), { type: arg.type });
    case "u64":
    case "i64":
    case "u128":
    case "i128":
      return nativeToScVal(BigInt(arg.value), { type: arg.type });
    case "address":
      return nativeToScVal(arg.value, { type: "address" });
    case "bool":
      return nativeToScVal(arg.value);
    case "string":
    case "symbol":
      return nativeToScVal(arg.value, { type: arg.type });
  }
}
