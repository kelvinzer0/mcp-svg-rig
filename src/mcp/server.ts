import { McpError, ErrorCodes, invalidRequest, methodNotFound } from "./errors";
import {
  ToolRegistry,
  PromptRegistry,
  ResourceRegistry,
  type ToolContext,
} from "./registry";
import {
  extractMessageId,
  isJsonRpcNotification,
  isJsonRpcRequest,
  negotiateProtocolVersion,
  type ClientInfo,
  type InitializeParams,
  type JsonRpcResponse,
  type ServerInfo,
} from "./types";

/**
 * Transport-owned, per-request context handed to the server core.
 * Transports fill this in (session id, live `sendNotification` bound to the
 * right SSE stream, abort signal, ...) and read back mutations after
 * `initialize` (negotiated `protocolVersion`, `clientInfo`).
 */
export interface ServerContext {
  sessionId: string;
  protocolVersion: string;
  clientInfo?: ClientInfo;
  signal?: AbortSignal;
  sendNotification(method: string, params?: unknown): void | Promise<void>;
  /** Called when the client sends `notifications/initialized`. */
  onInitialized?(clientInfo?: ClientInfo): void;
}

export interface McpServerOptions {
  serverInfo: ServerInfo;
  instructions?: string;
  tools: ToolRegistry;
  prompts: PromptRegistry;
  resources: ResourceRegistry;
  supportedProtocolVersions: readonly string[];
  latestProtocolVersion: string;
}

function success(id: JsonRpcResponse["id"], result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function failure(id: JsonRpcResponse["id"], err: McpError): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: err.toErrorObject() };
}

/**
 * The MCP server core: JSON-RPC dispatch (`initialize`, `tools/*`,
 * `prompts/*`, `resources/*`, `ping`, ...). Pure and transport-agnostic —
 * feed it parsed JSON values, get parsed JSON-RPC responses back.
 * Notifications yield `null`.
 */
export class McpServer {
  private readonly opts: McpServerOptions;

  constructor(opts: McpServerOptions) {
    this.opts = opts;
  }

  /**
   * Handle a single message or a batch (batching is accepted for
   * 2025-03-26-and-earlier clients; newer revisions deprecate it, but we
   * stay lenient rather than rejecting otherwise-valid clients).
   */
  async handle(
    message: unknown,
    ctx: ServerContext,
  ): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
    if (Array.isArray(message)) {
      const responses: JsonRpcResponse[] = [];
      for (const item of message) {
        const res = await this.handleSingle(item, ctx);
        if (res) responses.push(res);
      }
      return responses.length > 0 ? responses : null;
    }
    return this.handleSingle(message, ctx);
  }

  private async handleSingle(
    message: unknown,
    ctx: ServerContext,
  ): Promise<JsonRpcResponse | null> {
    if (isJsonRpcNotification(message)) {
      this.handleNotification(message.method, message.params, ctx);
      return null;
    }
    if (!isJsonRpcRequest(message)) {
      return failure(extractMessageId(message), invalidRequest("Invalid Request: not a JSON-RPC request"));
    }

    const { id, method, params } = message;
    try {
      const result = await this.dispatch(id, method, params ?? {}, ctx);
      return success(id, result);
    } catch (err) {
      if (err instanceof McpError) return failure(id, err);
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[mcp] unhandled error in ${method}:`, err);
      return failure(
        id,
        new McpError(ErrorCodes.InternalError, `Internal error: ${msg}`),
      );
    }
  }

  private handleNotification(
    method: string,
    params: Record<string, unknown> | undefined,
    ctx: ServerContext,
  ): void {
    switch (method) {
      case "notifications/initialized":
        ctx.onInitialized?.(ctx.clientInfo);
        break;
      case "notifications/cancelled":
        // Cancellation is handled at the transport layer via AbortSignal.
        void params;
        break;
      default:
        // Unknown notifications are ignored by design.
        break;
    }
  }

  private async dispatch(
    _id: JsonRpcResponse["id"],
    method: string,
    params: Record<string, unknown>,
    ctx: ServerContext,
  ): Promise<unknown> {
    switch (method) {
      case "initialize":
        return this.handleInitialize(params as InitializeParams, ctx);

      case "ping":
        return {};

      case "tools/list":
        return { tools: this.opts.tools.list() };

      case "tools/call": {
        const name = params.name;
        if (typeof name !== "string" || !name) {
          throw new McpError(ErrorCodes.InvalidParams, "tools/call requires a string 'name'");
        }
        const meta = (params._meta ?? {}) as Record<string, unknown>;
        const progressToken =
          typeof meta.progressToken === "string" || typeof meta.progressToken === "number"
            ? meta.progressToken
            : undefined;
        const toolCtx: ToolContext = {
          sessionId: ctx.sessionId,
          protocolVersion: ctx.protocolVersion,
          progressToken,
          signal: ctx.signal,
          sendProgress: async (progress, total, message) => {
            if (progressToken === undefined) return;
            await ctx.sendNotification("notifications/progress", {
              progressToken,
              progress,
              ...(total !== undefined ? { total } : {}),
              ...(message ? { message } : {}),
            });
          },
        };
        return this.opts.tools.call(name, params.arguments ?? {}, toolCtx);
      }

      case "prompts/list":
        return { prompts: this.opts.prompts.list() };

      case "prompts/get": {
        const name = params.name;
        if (typeof name !== "string" || !name) {
          throw new McpError(ErrorCodes.InvalidParams, "prompts/get requires a string 'name'");
        }
        const rawArgs = (params.arguments ?? {}) as Record<string, unknown>;
        const args: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawArgs)) args[k] = String(v);
        return this.opts.prompts.get(name, args, {
          sessionId: ctx.sessionId,
          protocolVersion: ctx.protocolVersion,
          signal: ctx.signal,
          sendProgress: () => {},
        });
      }

      case "resources/list":
        return { resources: this.opts.resources.list() };

      case "resources/templates/list":
        // We only register concrete resources; report no templates.
        return { resourceTemplates: [] };

      case "resources/read": {
        const uri = params.uri;
        if (typeof uri !== "string" || !uri) {
          throw new McpError(ErrorCodes.InvalidParams, "resources/read requires a string 'uri'");
        }
        return this.opts.resources.read(uri, {
          sessionId: ctx.sessionId,
          protocolVersion: ctx.protocolVersion,
          signal: ctx.signal,
          sendProgress: () => {},
        });
      }

      case "logging/setLevel":
        // Accepted for compatibility; we don't emit log notifications.
        return {};

      default:
        throw methodNotFound(method);
    }
  }

  private handleInitialize(params: InitializeParams, ctx: ServerContext) {
    const negotiated = negotiateProtocolVersion(params.protocolVersion);
    ctx.protocolVersion = negotiated;
    if (params.clientInfo) ctx.clientInfo = params.clientInfo;
    return {
      protocolVersion: negotiated,
      capabilities: {
        tools: { listChanged: false },
        prompts: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
        logging: {},
      },
      serverInfo: this.opts.serverInfo,
      ...(this.opts.instructions ? { instructions: this.opts.instructions } : {}),
    };
  }
}
