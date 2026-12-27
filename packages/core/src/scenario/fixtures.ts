import type { TypedArgument } from "./values.js";

interface Fixture {
  readonly alias: string;
  readonly methods: Readonly<Record<string, number | null>>;
}

// null means no arguments. A numeric bound means exactly one u32 argument.
export const fixtureInterfaces: Readonly<Record<string, Fixture>> = {
  "fixture:counter": { alias: "counter", methods: { get: null, increment: null, set: 4_294_967_295 } },
  "fixture:price": { alias: "price", methods: { get_price: null, quote: null, set_price: 4_294_967_295 } },
  "fixture:gate": { alias: "gate", methods: { is_enabled: null, execute: null, set_enabled: 1 } },
  "fixture:resource": { alias: "resource", methods: { get_size: null, get_head: null, touch_write: null, set_size: 65_536 } },
};

export function fixtureMethodError(contract: string, method: string, args: TypedArgument[]): string | undefined {
  if (!contract.startsWith("fixture:")) return;
  const fixture = fixtureInterfaces[contract];
  if (!fixture || !Object.hasOwn(fixture.methods, method)) return "Unknown fixture method or contract";
  const bound = fixture.methods[method];
  if (bound === null) return args.length === 0 ? undefined : "This fixture method takes no arguments";
  const [arg] = args;
  if (bound === undefined || args.length !== 1 || arg?.type !== "u32" || Number(arg.value) > bound) {
    return "Expected one u32 argument within the fixture range";
  }
}
