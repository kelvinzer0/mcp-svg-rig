import type { McpApp } from "../factory";
import { ErrorCodes, McpError } from "../mcp/errors";
import type { ServerContext } from "../mcp/server";
import {
  extractMessageId,
  isInitializeRequest,
  isNotificationOnly,
  type JsonRpcResponse,
} from "../mcp/types";
import type { McpSession } from "../session/session";
import { acceptsMediaType, encodeSseEvent, SSE_HEARTBEAT } from "../utils/sse";
import { newId } from "../utils/id";

/**
 * Streamable HTTP transport (MCP 2025-03-26 / 2025-06-18).
 *
 * One endpoint (`/mcp`) for everything:
 * - `POST`  JSON-RPC requests/notifications. Responses come back as either
 *           `application/json` or an SSE stream (`text/event-stream`),
 *           depending on the client's Accept header and server config.
 * - `GET`   optional server->client SSE stream (notifications, progress).
 *           Supports resumability: reconnect with `Last-Event-ID` to replay
 *           missed events.
 * - `DELETE` terminate the session.
 *
 * Sessions are stateful: `initialize` returns an `Mcp-Session-Id` header the
 * client MUST send on all subsequent requests. Unknown/expired session ids
 * get HTTP 404 so the client knows to re-initialize.
 */

const encoder = new TextEncoder();
const HEARTBEAT_MS = 25_000;

export interface StreamableOptions {
  /** Session id assigned by the Worker/DO router before forwarding (DO mode). */
  forcedSessionId?: string;
}

function jsonResponse(
  body: unknown,
  status: number,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function jsonRpcErrorResponse(
  status: number,
  code: number,
  message: string,
  id: JsonRpcResponse["id"] = null,
  headers: Record<string, string> = {},
): Response {
  const body: JsonRpcResponse = { jsonrpc: "2.0", id, error: { code, message } };
  return jsonResponse(body, status, headers);
}

function sessionHeaders(sessionId: string): Record<string, string> {
  return { "mcp-session-id": sessionId };
}

/** Look up a session, evicting + reporting `undefined` when expired. */
function getValidSession(app: McpApp, id: string): McpSession | undefined {
  const session = app.sessions.getSession(id);
  if (!session) return undefined;
  if (session.isExpired(app.config.sessionTtlMs)) {
    app.sessions.deleteSession(id);
    return undefined;
  }
  return session;
}

/**
 * The session id *presented by the client*. Deliberately NOT the router's
 * forced id: in Durable Object mode the Worker assigns a fresh id to route
 * header-less requests (so `initialize` can create its session there), and
 * using that as the presented id would make missing-header requests look
 * like they named a valid session. `opts.forcedSessionId` is only used as
 * the id for a session being created by `initialize`.
 */
function requestSessionId(request: Request, _opts: StreamableOptions): string | undefined {
  return request.headers.get("mcp-session-id") ?? undefined;
}

function unsupportedProtocolVersion(request: Request, app: McpApp): boolean {
  const header = request.headers.get("mcp-protocol-version");
  return !!header && !app.config.supportedProtocolVersions.includes(header);
}

export async function handleStreamableHttp(
  request: Request,
  app: McpApp,
  opts: StreamableOptions = {},
): Promise<Response> {
  switch (request.method) {
    case "POST":
      return handlePost(request, app, opts);
    case "GET":
      return handleGetStream(request, app, opts);
    case "DELETE":
      return handleDelete(request, app, opts);
    default:
      return jsonRpcErrorResponse(
        405,
        ErrorCodes.InvalidRequest,
        `Method ${request.method} not allowed on /mcp`,
        null,
        { allow: "GET, POST, DELETE" },
      );
  }
}

async function handlePost(
  request: Request,
  app: McpApp,
  opts: StreamableOptions,
): Promise<Response> {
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

  const initialize = isInitializeRequest(parsed);
  let session: McpSession;

  if (initialize) {
    session = app.sessions.createSession(
      opts.forcedSessionId ?? request.headers.get("mcp-session-id") ?? newId(),
    );
  } else {
    const sessionId = requestSessionId(request, opts);
    if (!sessionId) {
      return jsonRpcErrorResponse(
        400,
        ErrorCodes.InvalidRequest,
        "Missing Mcp-Session-Id header (required for all requests after initialize)",
      );
    }
    const existing = getValidSession(app, sessionId);
    if (!existing) {
      return jsonRpcErrorResponse(404, ErrorCodes.InvalidRequest, "Session not found or expired");
    }
    session = existing;
    if (unsupportedProtocolVersion(request, app)) {
      return jsonRpcErrorResponse(
        400,
        ErrorCodes.InvalidRequest,
        `Unsupported MCP-Protocol-Version: ${request.headers.get("mcp-protocol-version")}`,
        extractMessageId(parsed),
        sessionHeaders(session.id),
      );
    }
  }

  const abort = new AbortController();
  const onAbort = () => abort.abort();
  request.signal.addEventListener("abort", onAbort, { once: true });

  // The stream (if any) that receives this request's responses + progress.
  let postController: ReadableStreamDefaultController<Uint8Array> | null = null;

  /** Emit one JSON-RPC message; logs it for resumability either way. */
  const emit = (data: string): void => {
    if (postController) {
      // Response belongs to this POST stream. Log it (without live fan-out,
      // the client is reading it here) so a GET reconnect can replay it.
      const stored = session.eventLog.append(data, undefined, { notify: false });
      try {
        postController.enqueue(encoder.encode(encodeSseEvent({ id: stored.id, data })));
      } catch {
        postController = null;
      }
    } else {
      // No POST stream: broadcast to any live GET streams + the event log.
      session.broadcast(data);
    }
  };

  const ctx: ServerContext = {
    sessionId: session.id,
    protocolVersion: session.protocolVersion,
    clientInfo: session.clientInfo,
    signal: abort.signal,
    sendNotification: (method, params) => {
      emit(JSON.stringify({ jsonrpc: "2.0", method, ...(params !== undefined ? { params } : {}) }));
    },
    onInitialized: (clientInfo) => {
      session.setClientInfo(clientInfo ?? ctx.clientInfo);
      session.markInitialized();
    },
  };

  const persistInitialize = () => {
    if (initialize) {
      session.setProtocolVersion(ctx.protocolVersion);
      session.setClientInfo(ctx.clientInfo);
    }
  };

  try {
    // Notifications never get a response body: 202 Accepted.
    if (isNotificationOnly(parsed)) {
      await app.server.handle(parsed, ctx);
      persistInitialize();
      return new Response(null, { status: 202, headers: sessionHeaders(session.id) });
    }

    const wantsSse =
      app.config.streamableResponseMode === "sse-if-accepted" &&
      acceptsMediaType(request, "text/event-stream");

    if (!wantsSse) {
      const result = await app.server.handle(parsed, ctx);
      persistInitialize();
      if (result === null) {
        return new Response(null, { status: 202, headers: sessionHeaders(session.id) });
      }
      return jsonResponse(result, 200, sessionHeaders(session.id));
    }

    // SSE response mode: stream progress notifications + final response(s),
    // each as an SSE event with a resumable id, then close.
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        postController = controller;
        const heartbeat = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(SSE_HEARTBEAT));
          } catch {
            clearInterval(heartbeat);
          }
        }, HEARTBEAT_MS);

        void (async () => {
          try {
            const result = await app.server.handle(parsed, ctx);
            persistInitialize();
            if (result !== null) {
              for (const response of Array.isArray(result) ? result : [result]) {
                emit(JSON.stringify(response));
              }
            }
          } catch (err) {
            const mcpErr =
              err instanceof McpError
                ? err
                : new McpError(ErrorCodes.InternalError, "Internal error");
            emit(
              JSON.stringify({
                jsonrpc: "2.0",
                id: extractMessageId(parsed),
                error: mcpErr.toErrorObject(),
              }),
            );
          } finally {
            clearInterval(heartbeat);
            postController = null;
            try {
              controller.close();
            } catch {
              /* already closed/cancelled */
            }
          }
        })();
      },
      cancel() {
        abort.abort();
        postController = null;
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        ...sessionHeaders(session.id),
      },
    });
  } finally {
    request.signal.removeEventListener("abort", onAbort);
  }
}

function handleGetStream(request: Request, app: McpApp, opts: StreamableOptions): Response {
  if (!acceptsMediaType(request, "text/event-stream")) {
    return jsonRpcErrorResponse(
      406,
      ErrorCodes.InvalidRequest,
      "GET /mcp requires Accept: text/event-stream",
    );
  }
  const sessionId = requestSessionId(request, opts);
  if (!sessionId) {
    return jsonRpcErrorResponse(
      400,
      ErrorCodes.InvalidRequest,
      "Missing Mcp-Session-Id header (required for all requests after initialize)",
    );
  }
  const session = getValidSession(app, sessionId);
  if (!session) {
    return jsonRpcErrorResponse(404, ErrorCodes.InvalidRequest, "Session not found or expired");
  }
  if (unsupportedProtocolVersion(request, app)) {
    return jsonRpcErrorResponse(
      400,
      ErrorCodes.InvalidRequest,
      `Unsupported MCP-Protocol-Version: ${request.headers.get("mcp-protocol-version")}`,
      null,
      sessionHeaders(session.id),
    );
  }

  const lastEventId = request.headers.get("last-event-id");

  // Assigned in start(), invoked from cancel() — both closures share this
  // variable, so no per-stream global state is needed.
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const enqueueEvent = (id: string, data: string, event?: string) => {
        controller.enqueue(
          encoder.encode(encodeSseEvent({ id, data, ...(event ? { event } : {}) })),
        );
      };
      // 1) Replay anything the client missed (resumability)...
      for (const missed of session.eventLog.since(lastEventId)) {
        try {
          enqueueEvent(missed.id, missed.data, missed.event);
        } catch {
          return;
        }
      }
      // 2) ...then stream live events until disconnect.
      const unsubscribe = session.eventLog.subscribe((stored) => {
        enqueueEvent(stored.id, stored.data, stored.event);
      });
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(SSE_HEARTBEAT));
        } catch {
          unsubscribe();
          clearInterval(heartbeat);
        }
      }, HEARTBEAT_MS);
      cleanup = () => {
        unsubscribe();
        clearInterval(heartbeat);
      };
    },
    cancel() {
      cleanup?.();
      cleanup = null;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      ...sessionHeaders(session.id),
    },
  });
}

function handleDelete(request: Request, app: McpApp, opts: StreamableOptions): Response {
  const sessionId = requestSessionId(request, opts);
  if (!sessionId) {
    return jsonRpcErrorResponse(
      400,
      ErrorCodes.InvalidRequest,
      "Missing Mcp-Session-Id header (required for all requests after initialize)",
    );
  }
  if (!getValidSession(app, sessionId)) {
    return jsonRpcErrorResponse(404, ErrorCodes.InvalidRequest, "Session not found or expired");
  }
  app.sessions.deleteSession(sessionId);
  return new Response(null, { status: 204, headers: sessionHeaders(sessionId) });
}
