import { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from "./mcp/types";

export type StreamableResponseMode = "sse-if-accepted" | "json";

export interface AppConfig {
  serverName: string;
  serverVersion: string;
  instructions?: string;
  /** Origins allowed for CORS / Origin validation. `["*"]` (default) allows any. */
  corsOrigins: string[];
  /**
   * Optional shared-secret bearer token. Leave unset for local development.
   * Production deployments should replace `http/auth.ts` with real OAuth/JWT
   * verification instead of relying on this.
   */
  authToken?: string;
  sessionTtlMs: number;
  /** Max SSE events kept per session for Streamable HTTP resumability replay. */
  maxStoredEvents: number;
  /**
   * How POST /mcp responses are delivered:
   * - "sse-if-accepted": SSE stream when the client accepts `text/event-stream`.
   * - "json": always a single `application/json` JSON-RPC response.
   */
  streamableResponseMode: StreamableResponseMode;
  supportedProtocolVersions: readonly string[];
  latestProtocolVersion: string;
}

/**
 * Minimal structural view of the `MCP_SESSION` Durable Object namespace
 * binding (avoids depending on the full branded-namespace types here).
 */
export interface SessionDurableObjectBinding {
  getByName(name: string): { fetch(request: Request): Promise<Response> };
}

/** Cloudflare Worker bindings + vars. `MCP_SESSION` is a Durable Object namespace. */
export interface WorkerEnv {
  MCP_SESSION?: SessionDurableObjectBinding;
  MCP_AUTH_TOKEN?: string;
  ALLOWED_ORIGINS?: string;
  MCP_SERVER_NAME?: string;
  MCP_SERVER_VERSION?: string;
  MCP_SESSION_TTL_SECONDS?: string;
  MCP_MAX_STORED_EVENTS?: string;
  MCP_STREAMABLE_MODE?: string;
}

function parseList(value: string | undefined): string[] {
  if (!value) return ["*"];
  const items = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? items : ["*"];
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function configFromEnv(env: WorkerEnv): AppConfig {
  const mode = env.MCP_STREAMABLE_MODE;
  return {
    serverName: env.MCP_SERVER_NAME?.trim() || "mcp-svg-rig",
    serverVersion: env.MCP_SERVER_VERSION?.trim() || "0.1.0",
    corsOrigins: parseList(env.ALLOWED_ORIGINS),
    authToken: env.MCP_AUTH_TOKEN?.trim() || undefined,
    sessionTtlMs: parsePositiveInt(env.MCP_SESSION_TTL_SECONDS, 3600) * 1000,
    maxStoredEvents: parsePositiveInt(env.MCP_MAX_STORED_EVENTS, 1000),
    streamableResponseMode: mode === "json" ? "json" : "sse-if-accepted",
    supportedProtocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
    latestProtocolVersion: LATEST_PROTOCOL_VERSION,
  };
}
