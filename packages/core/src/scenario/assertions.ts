import { z } from "zod";
import { argumentSchema, integerSchema } from "./values.js";

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/)
  .refine((v) => !/S[A-Z2-7]{55}/.test(v), "Expected a public reference");
const event = {
  id,
  contract: id,
  topics: z.array(argumentSchema).max(4),
  data: argumentSchema.optional(),
};
const state = {
  id,
  contract: id,
  key: argumentSchema,
  durability: z.enum(["persistent", "temporary"]),
};
// The widest possible difference between two like-typed v1 values is 2^128 - 1.
function parseDelta(value: string) {
  if (!/^(0|-?[1-9][0-9]{0,38})$/.test(value)) return null;
  const limit = 1n << 128n;
  const delta = BigInt(value);
  return delta > -limit && delta < limit ? delta : null;
}
const deltaSchema = z.string().refine((v) => parseDelta(v) !== null, "Expected an exact integer difference");

const stateChange = z.strictObject({
  ...state,
  type: z.literal("expectedStateChange"),
  kind: z.enum(["created", "updated", "deleted"]),
  before: argumentSchema.optional(),
  after: argumentSchema.optional(),
  delta: deltaSchema.optional(),
}).superRefine((rule, context) => {
  if ((rule.kind === "created" && rule.before) || (rule.kind === "deleted" && rule.after)) {
    context.addIssue({ code: "custom", message: "Value conflicts with the state transition" });
  }
  if (rule.delta !== undefined) {
    if (rule.kind !== "updated") {
      context.addIssue({ code: "custom", message: "Delta requires an update" });
    }
    const { before, after } = rule;
    const start = integerSchema.safeParse(before);
    const end = integerSchema.safeParse(after);
    if ((before && !start.success) || (after && !end.success)) {
      context.addIssue({ code: "custom", message: "Delta requires integer evidence" });
    } else if (start.success && end.success && start.data.type !== end.data.type) {
      context.addIssue({ code: "custom", message: "Delta requires matching integer types" });
    } else if (start.success && end.success &&
        BigInt(end.data.value) - BigInt(start.data.value) !== parseDelta(rule.delta)) {
      context.addIssue({ code: "custom", message: "Delta conflicts with the declared values" });
    }
  }
});

/** Declarations only. The evaluator owns evidence availability and verdicts in TMP-016. */
export const assertionSchema = z.discriminatedUnion("type", [
  z.strictObject({ id, type: z.literal("expectedOutcome"), value: z.enum(["SUCCESS", "FAILED"]) }),
  z.strictObject({ id, type: z.literal("minReturn"), value: integerSchema }),
  z.strictObject({ id, type: z.literal("maxReturn"), value: integerSchema }),
  z.strictObject({ id, type: z.literal("maxReturnDrift"), value: integerSchema.refine(
    (v) => !v.value.startsWith("-"), "Maximum absolute drift cannot be negative",
  ) }),
  z.strictObject({ ...event, type: z.literal("requireEvent") }),
  z.strictObject({ ...event, type: z.literal("forbidEvent") }),
  stateChange,
]);
export type AssertionSpec = z.infer<typeof assertionSchema>;
