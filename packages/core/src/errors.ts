/** An error with a message safe to display in the CLI. */
export class TempaError extends Error {
  override readonly name = "TempaError";
}
