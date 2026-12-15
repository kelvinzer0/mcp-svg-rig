import type { McpApp } from "../factory";
import { ErrorCodes } from "../mcp/errors";
import type { ServerContext } from "../mcp/server";
import { isInitializeRequest } from "../mcp/types";
import { acceptsMediaType, encodeSseEvent, SSE_HEARTBEAT } from "../utils/sse";
import { newId } from "../utils/id";
import { jsonRpcErrorResponse } from "./streamable";

/**
 * Legacy SSE transport (MCP 2024-11-05) — kept for older clients.
 *
 * Flow:
 * 1. `GET /sse` opens an SSE stream; the first event is
 *    `event: endpoint` with `data: /messages?sessionId=<id>`.
 * 2. The client POSTs every JSON-RPC message to that endpoint; the server
 *    always replies `202 Accepted` and sends responses/notifications back
 *    over the SSE stream.
 * 3. Disconnecting the SSE stream terminates the session.
 *
 * There is no resumability here (unlike Streamable HTTP): missed events are
 * simply lost. New clients should prefer `/mcp`.
 */

const encoder = new TextEncoder();
const HEARTBEAT_MS = 25_000;

export interface LegacySseOptions {
  /** Session id assigned by the Worker/DO router before forwarding (DO mode). */
  forcedSessionId?: string;
}

/** 400 used by the Worker entry when a `/messages` POST has no sessionId to route by. */
export function missingLegacySessionResponse(): Response {
  return jsonRpcErrorResponse(
    400,
    ErrorCodes.InvalidRequest,
    "Missing sessionId query parameter (expected /messages?sessionId=<id>)",
  );
}

export function handleLegacySse(
  request: Request,
  app: McpApp,
  opts: LegacySseOptions = {},
): Response {
  if (!acceptsMediaType(request, "text/event-stream")) {
    return jsonRpcErrorResponse(
      406,
      ErrorCodes.InvalidRequest,
      "GET /sse requires Accept: text/event-stream",
    );
  }

  const session = app.sessions.createSession(opts.forcedSessionId ?? newId());
  let cleanupHeartbeat: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      session.legacyController = controller;
      controller.enqueue(
        encoder.encode(
          encodeSseEvent({
            event: "endpoint",
            data: `/messages?sessionId=${encodeURIComponent(session.id)}`,
          }),
        ),
      );
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(SSE_HEARTBEAT));
        } catch {
          clearInterval(heartbeat);
        }
      }, HEARTBEAT_MS);
      cleanupHeartbeat = () => clearInterval(heartbeat);
    },
    cancel() {
      // Client disconnected: the legacy transport session is over.
      cleanupHeartbeat?.();
      session.legacyController = null;
      app.sessions.deleteSession(session.id);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
    },
  });
}

export async function handleLegacyMessage(
  request: Request,
  app: McpApp,
  opts: LegacySseOptions = {},
): Promise<Response> {
  const url = new URL(request.url);
  const sessionId =
    url.searchParams.get("sessionId") ?? opts.forcedSessionId ?? undefined;
  if (!sessionId) return missingLegacySessionResponse();

  const session = app.sessions.getSession(sessionId);
  if (!session || session.isExpired(app.config.sessionTtlMs)) {
    if (session) app.sessions.deleteSession(sessionId);
    return jsonRpcErrorResponse(404, ErrorCodes.InvalidRequest, "Session not found or expired");
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return jsonRpcErrorResponse(415, ErrorCodes.InvalidRequest, "Content-Type must be application/json");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(await request.text());
  } catch {
    return jsonRpcErrorResponse(400, ErrorCodes.ParseError, "Parse error: body is not valid JSON");
  }

  const ctx: ServerContext = {
    sessionId: session.id,
    protocolVersion: session.protocolVersion,
    clientInfo: session.clientInfo,
    signal: request.signal,
    sendNotification: (method, params) => {
      session.sendLegacy(
        JSON.stringify({ jsonrpc: "2.0", method, ...(params !== undefined ? { params } : {}) }),
      );
    },
    onInitialized: (clientInfo) => {
      session.setClientInfo(clientInfo ?? ctx.clientInfo);
      session.markInitialized();
    },
  };

  const result = await app.server.handle(parsed, ctx);

  if (isInitializeRequest(parsed)) {
    session.setProtocolVersion(ctx.protocolVersion);
    session.setClientInfo(ctx.clientInfo);
  }
  if (result !== null) {
    for (const response of Array.isArray(result) ? result : [result]) {
      session.sendLegacy(JSON.stringify(response));
    }
  }

  // Legacy spec: accepted messages are acknowledged with 202; the actual
  // JSON-RPC response travels over the SSE stream.
  return new Response(null, { status: 202 });
}
