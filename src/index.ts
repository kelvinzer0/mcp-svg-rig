import { configFromEnv, type AppConfig, type WorkerEnv } from "./config";
import { createInMemoryApp, type McpApp } from "./factory";
import { authenticate } from "./http/auth";
import { handlePreflight, isOriginAllowed, withCors } from "./http/cors";
import { ErrorCodes } from "./mcp/errors";
import {
  handleMcpRequest,
  isMcpPath,
  LEGACY_MESSAGES_PATH,
  normalizePath,
  STREAMABLE_PATH,
} from "./transport/handler";
import { missingLegacySessionResponse } from "./transport/legacy-sse";
import { newId } from "./utils/id";

export { SessionDO } from "./durable/SessionDO";
export type { WorkerEnv };

/**
 * Worker entry point. Responsibilities (and nothing more):
 * health/info routes, CORS preflight, Origin check, auth hook, then routing
 * each MCP request either to its per-session Durable Object (stateful,
 * resumable — production) or to a process-local in-memory app (fallback when
 * the `MCP_SESSION` binding is absent, e.g. plain unit tests).
 *
 * All protocol logic lives in `src/transport/*` + `src/mcp/*`; the Durable
 * Object in `src/durable/SessionDO.ts` runs the exact same handlers.
 */

/** In-memory fallback app (per-isolate; sessions don't survive redeploys/evictions). */
let fallbackApp: McpApp | undefined;
function getFallbackApp(config: AppConfig): McpApp {
  fallbackApp ??= createInMemoryApp(config);
  return fallbackApp;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function jsonRpcError(
  status: number,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return json(
    { jsonrpc: "2.0", id: null, error: { code: ErrorCodes.InvalidRequest, message } },
    status,
    headers,
  );
}

/**
 * Decide which Durable Object (= session) a request belongs to.
 * Returns `null` when the request must be answered directly with an error.
 */
function resolveRouteSessionId(request: Request, url: URL): string | null {
  const path = normalizePath(url.pathname);

  if (path === LEGACY_MESSAGES_PATH) {
    // Legacy message posts carry their session in the query string.
    return url.searchParams.get("sessionId");
  }

  // Streamable /mcp and legacy /sse: session header wins. When absent we
  // must still pick a DO — `initialize` (POST) and `GET /sse` create their
  // session there under a fresh id; any other request without a session
  // header is rejected by the transport with 400 inside that DO.
  const headerId = request.headers.get("mcp-session-id");
  if (headerId) return headerId;
  return newId();
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const config = configFromEnv(env);
    const url = new URL(request.url);
    const path = normalizePath(url.pathname);

    try {
      // ---- health / info -------------------------------------------------
      if (path === "/" || path === "/health") {
        if (request.method !== "GET") {
          return withCors(jsonRpcError(405, `Method ${request.method} not allowed`, { allow: "GET" }), request, config);
        }
        return withCors(
          json({
            status: "ok",
            server: { name: config.serverName, version: config.serverVersion },
            transports: {
              streamableHttp: STREAMABLE_PATH,
              legacySse: "/sse",
              legacyMessages: LEGACY_MESSAGES_PATH,
            },
            protocolVersions: config.supportedProtocolVersions,
            durableObjectSessions: Boolean(env.MCP_SESSION),
          }),
          request,
          config,
        );
      }

      if (!isMcpPath(path)) {
        return withCors(jsonRpcError(404, `Not found: ${path}`), request, config);
      }

      // ---- browser / security gates --------------------------------------
      if (request.method === "OPTIONS") {
        return handlePreflight(request, config);
      }
      if (!isOriginAllowed(request, config)) {
        return withCors(jsonRpcError(403, "Origin not allowed"), request, config);
      }
      if (!authenticate(request, config)) {
        return withCors(
          jsonRpcError(401, "Unauthorized: missing or invalid bearer token"),
          request,
          config,
        );
      }

      // ---- route to per-session Durable Object (stateful) ----------------
      if (env.MCP_SESSION) {
        const sessionId = resolveRouteSessionId(request, url);
        if (!sessionId) {
          return withCors(missingLegacySessionResponse(), request, config);
        }
        const stub = env.MCP_SESSION.getByName(sessionId);
        const forwardedHeaders = new Headers(request.headers);
        forwardedHeaders.set("x-mcp-session-id", sessionId);
        const forwarded = new Request(request, { headers: forwardedHeaders });
        const response = await stub.fetch(forwarded);
        return withCors(response, request, config);
      }

      // ---- fallback: in-memory sessions in this isolate ------------------
      const response = await handleMcpRequest(request, getFallbackApp(config));
      return withCors(response, request, config);
    } catch (err) {
      console.error("[worker] unhandled error:", err);
      return withCors(
        jsonRpcError(500, "Internal server error"),
        request,
        config,
      );
    }
  },
};
