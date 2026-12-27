import { z } from "zod";

export const rpcTimeoutMs = z.int().min(1_000).max(30_000).default(5_000);
export const transactionTimeoutSeconds = z.int().min(30).max(300).default(120);
export const runtimeLimits = z.strictObject({
  rpcTimeoutMs,
  transactionTimeoutSeconds,
  confirmationTimeoutMs: z.int().min(1_000).max(120_000).default(30_000),
}).prefault({});
export type RuntimeLimits = z.infer<typeof runtimeLimits>;
