/**
 * Minimal MCP + JSON-RPC 2.0 wire types.
 *
 * Kept transport-agnostic: both the Streamable HTTP and legacy SSE transports
 * speak these shapes, and the server core never sees HTTP concerns.
 */

export type JsonRpcId = string | number;

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcNotification {
  jsonrpc: "2.0";
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcErrorObject {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: JsonRpcId | null;
  result?: unknown;
  error?: JsonRpcErrorObject;
}

export type JsonRpcMessage = JsonRpcRequest | JsonRpcNotification;

export interface ClientInfo {
  name: string;
  version: string;
}

export interface ServerInfo {
  name: string;
  version: string;
}

export interface InitializeParams {
  protocolVersion?: string;
  capabilities?: Record<string, unknown>;
  clientInfo?: ClientInfo;
  [key: string]: unknown;
}

export interface InitializeResult {
  protocolVersion: string;
  capabilities: {
    tools: { listChanged: boolean };
    prompts: { listChanged: boolean };
    resources: { subscribe: boolean; listChanged: boolean };
    logging?: Record<string, never>;
  };
  serverInfo: ServerInfo;
  instructions?: string;
}

/* ------------------------------------------------------------------ */
/* Protocol versions                                                   */
/* ------------------------------------------------------------------ */

/** Newest first. The first entry is what we negotiate to by default. */
export const SUPPORTED_PROTOCOL_VERSIONS: readonly string[] = [
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];

export const LATEST_PROTOCOL_VERSION: string = SUPPORTED_PROTOCOL_VERSIONS[0]!;

/**
 * Negotiate a protocol version per the MCP lifecycle spec:
 * use the client's requested version when supported, otherwise fall back
 * to our latest (the client decides whether to continue with it).
 */
export function negotiateProtocolVersion(requested: string | undefined): string {
  if (requested && SUPPORTED_PROTOCOL_VERSIONS.includes(requested)) {
    return requested;
  }
  return LATEST_PROTOCOL_VERSION;
}

/* ------------------------------------------------------------------ */
/* Guards / parsing helpers                                            */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Lenient JSON-RPC validation: a request needs a string `method` and an
 * `id` (string | number). A present `jsonrpc` field must be `"2.0"`.
 */
export function isJsonRpcRequest(value: unknown): value is JsonRpcRequest {
  if (!isRecord(value)) return false;
  if (value.method === undefined || typeof value.method !== "string") return false;
  if (typeof value.id !== "string" && typeof value.id !== "number") return false;
  if (value.jsonrpc !== undefined && value.jsonrpc !== "2.0") return false;
  return true;
}

export function isJsonRpcNotification(value: unknown): value is JsonRpcNotification {
  if (!isRecord(value)) return false;
  if (typeof value.method !== "string") return false;
  if ("id" in value && value.id !== undefined) return false;
  if (value.jsonrpc !== undefined && value.jsonrpc !== "2.0") return false;
  return true;
}

/** Extract the id of a message if it has one (used for error responses). */
export function extractMessageId(value: unknown): JsonRpcId | null {
  if (!isRecord(value)) return null;
  return typeof value.id === "string" || typeof value.id === "number" ? value.id : null;
}

/** True when the single message (or every message in a batch) is a notification. */
export function isNotificationOnly(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0 && value.every(isJsonRpcNotification);
  }
  return isJsonRpcNotification(value);
}

export function isInitializeRequest(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(isInitializeRequest);
  return isJsonRpcRequest(value) && value.method === "initialize";
}
