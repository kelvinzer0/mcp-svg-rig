import type { JsonRpcErrorObject } from "./types";

/** JSON-RPC 2.0 standard error codes (+ the MCP resource-not-found code). */
export const ErrorCodes = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32603,
  /** MCP: resource not found (resources/read). */
  ResourceNotFound: -32002,
} as const;

/** Error type tool/prompt/resource handlers can throw to control the wire code. */
export class McpError extends Error {
  readonly code: number;
  readonly data?: unknown;

  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.name = "McpError";
    this.code = code;
    this.data = data;
  }

  toErrorObject(): JsonRpcErrorObject {
    return this.data !== undefined
      ? { code: this.code, message: this.message, data: this.data }
      : { code: this.code, message: this.message };
  }
}

export const parseError = (message = "Parse error"): McpError =>
  new McpError(ErrorCodes.ParseError, message);

export const invalidRequest = (message = "Invalid Request"): McpError =>
  new McpError(ErrorCodes.InvalidRequest, message);

export const methodNotFound = (method: string): McpError =>
  new McpError(ErrorCodes.MethodNotFound, `Method not found: ${method}`);

export const invalidParams = (message: string): McpError =>
  new McpError(ErrorCodes.InvalidParams, message);

export const internalError = (message = "Internal error"): McpError =>
  new McpError(ErrorCodes.InternalError, message);
