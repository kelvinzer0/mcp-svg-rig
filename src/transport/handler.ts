import type { McpApp } from "../factory";
import { ErrorCodes } from "../mcp/errors";
import { handleLegacyMessage, handleLegacySse, type LegacySseOptions } from "./legacy-sse";
import { handleStreamableHttp, jsonRpcErrorResponse, type StreamableOptions } from "./streamable";

/**
 * Transport dispatcher shared by the Worker entry (in-memory mode) and the
 * Durable Object (stateful mode). Routing is purely by path:
 *
 * - `/mcp`      Streamable HTTP (current spec)
 * - `/sse`      legacy SSE stream  (2024-11-05)
 * - `/messages` legacy SSE message endpoint
 */

export const STREAMABLE_PATH = "/mcp";
export const LEGACY_SSE_PATH = "/sse";
export const LEGACY_MESSAGES_PATH = "/messages";

export function normalizePath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

export function isMcpPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return path === STREAMABLE_PATH || path === LEGACY_SSE_PATH || path === LEGACY_MESSAGES_PATH;
}

export interface HandlerOptions extends StreamableOptions, LegacySseOptions {}

export async function handleMcpRequest(
  request: Request,
  app: McpApp,
  opts: HandlerOptions = {},
): Promise<Response> {
  const path = normalizePath(new URL(request.url).pathname);

  switch (path) {
    case STREAMABLE_PATH:
      return handleStreamableHttp(request, app, opts);

    case LEGACY_SSE_PATH:
      if (request.method !== "GET") {
        return jsonRpcErrorResponse(405, ErrorCodes.InvalidRequest, "GET required for /sse", null, {
          allow: "GET",
        });
      }
      return handleLegacySse(request, app, opts);

    case LEGACY_MESSAGES_PATH:
      if (request.method !== "POST") {
        return jsonRpcErrorResponse(405, ErrorCodes.InvalidRequest, "POST required for /messages", null, {
          allow: "POST",
        });
      }
      return handleLegacyMessage(request, app, opts);

    default:
      return jsonRpcErrorResponse(404, ErrorCodes.InvalidRequest, `Unknown path: ${path}`);
  }
}
