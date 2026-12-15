import type { AppConfig } from "../config";

/**
 * OPTIONAL shared-secret auth hook.
 *
 * If `MCP_AUTH_TOKEN` is unset every request is allowed (local development).
 * If set, requests must send `Authorization: Bearer <token>`.
 *
 * This is deliberately a tiny seam, NOT production authentication: remote
 * MCP servers in production should verify OAuth 2.1 access tokens (or your
 * own JWT/session scheme) here. Swap the body of `authenticate` and keep the
 * signature — the Worker entry already calls it before routing.
 */

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function authenticate(request: Request, config: AppConfig): boolean {
  if (!config.authToken) return true;
  const header = request.headers.get("authorization") ?? "";
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return false;
  return timingSafeEqual(token.trim(), config.authToken);
}
