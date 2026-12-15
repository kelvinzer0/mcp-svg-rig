/** Generate a UUID using the platform crypto (available in Workers + Node >= 19). */
export function newId(): string {
  return crypto.randomUUID();
}
