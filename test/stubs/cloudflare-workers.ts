/**
 * Minimal stand-in for the `cloudflare:workers` module so unit tests can
 * import the Worker entry point under Node/Vitest. Wrangler replaces this
 * with the real module at deploy time.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class DurableObject {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    protected ctx: any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    protected env: any,
  ) {}
}
