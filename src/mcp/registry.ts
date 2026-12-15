import { McpError, ErrorCodes } from "./errors";

/**
 * Plugin registries: tools, prompts, resources.
 *
 * A tool/prompt/resource module only depends on these types + the
 * registration functions in `src/tools/*`. Nothing here knows about HTTP,
 * SSE, Durable Objects, or Cloudflare — swap the transport freely.
 */

export interface ToolContext {
  sessionId: string;
  protocolVersion: string;
  /** `_meta.progressToken` from the tools/call request, when supplied. */
  progressToken?: string | number;
  /** Emit a `notifications/progress` (no-op when no progressToken was given). */
  sendProgress(progress: number, total?: number, message?: string): void | Promise<void>;
  /** Abort signal for the client request (e.g. client disconnected / cancelled). */
  signal?: AbortSignal;
}

export interface TextContent {
  type: "text";
  text: string;
  [key: string]: unknown;
}

export interface ToolCallResult {
  content: TextContent[];
  isError?: boolean;
  [key: string]: unknown;
}

export function textResult(text: string): ToolCallResult {
  return { content: [{ type: "text", text }] };
}

export function jsonResult(value: unknown): ToolCallResult {
  return {
    content: [
      {
        type: "text",
        text:
          typeof value === "string" ? value : JSON.stringify(value, null, 2),
      },
    ],
  };
}

export type ToolHandler<I = Record<string, unknown>> = (
  input: I,
  ctx: ToolContext,
) => Promise<ToolCallResult | unknown> | ToolCallResult | unknown;

export interface ToolDefinition<I = Record<string, unknown>> {
  name: string;
  title?: string;
  description?: string;
  /** JSON Schema for the tool arguments (`type: "object"` expected). */
  inputSchema: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
    [key: string]: unknown;
  };
  handler: ToolHandler<I>;
}

export function defineTool<I = Record<string, unknown>>(
  tool: ToolDefinition<I>,
): ToolDefinition<I> {
  return tool;
}

function checkPrimitiveType(value: unknown, expected: string): boolean {
  switch (expected) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "boolean":
      return typeof value === "boolean";
    case "object":
      return typeof value === "object" && value !== null && !Array.isArray(value);
    case "array":
      return Array.isArray(value);
    default:
      return true; // unknown schema type: don't reject
  }
}

/**
 * Shallow argument validation against the declared JSON Schema:
 * `required` properties must be present and declared primitive types must
 * match. Full JSON-Schema validation is intentionally out of scope — plug
 * in a validator here if you need stricter guarantees.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function validateToolInput(tool: ToolDefinition<any>, args: unknown): Record<string, unknown> {
  if (args === undefined || args === null) args = {};
  if (typeof args !== "object" || Array.isArray(args)) {
    throw new McpError(ErrorCodes.InvalidParams, `Tool '${tool.name}' expects an object of arguments`);
  }
  const record = args as Record<string, unknown>;
  const schema = tool.inputSchema as {
    required?: string[];
    properties?: Record<string, { type?: string }>;
  };
  for (const key of schema.required ?? []) {
    if (record[key] === undefined) {
      throw new McpError(ErrorCodes.InvalidParams, `Tool '${tool.name}' is missing required argument '${key}'`);
    }
  }
  for (const [key, propSchema] of Object.entries(schema.properties ?? {})) {
    const value = record[key];
    if (value !== undefined && propSchema.type && !checkPrimitiveType(value, propSchema.type)) {
      throw new McpError(
        ErrorCodes.InvalidParams,
        `Tool '${tool.name}' argument '${key}' must be of type ${propSchema.type}`,
      );
    }
  }
  return record;
}

function toToolCallResult(value: unknown): ToolCallResult {
  if (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as ToolCallResult).content)
  ) {
    return value as ToolCallResult;
  }
  if (typeof value === "string") return textResult(value);
  return jsonResult(value);
}

export class ToolRegistry {
  // Stored erasure-typed: each tool keeps its own input type at the
  // `defineTool` call site; dispatch always goes through validation first.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly tools = new Map<string, ToolDefinition<any>>();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  register(tool: ToolDefinition<any>): this {
    if (this.tools.has(tool.name)) {
      throw new Error(`Duplicate tool registration: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
    return this;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get(name: string): ToolDefinition<any> | undefined {
    return this.tools.get(name);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  /** Wire shape for `tools/list`. */
  list(): Array<Record<string, unknown>> {
    return [...this.tools.values()].map((t) => ({
      name: t.name,
      ...(t.title ? { title: t.title } : {}),
      ...(t.description ? { description: t.description } : {}),
      inputSchema: t.inputSchema,
      ...(t.annotations ? { annotations: t.annotations } : {}),
    }));
  }

  /**
   * Execute a tool. `McpError`s (InvalidParams etc.) propagate as
   * JSON-RPC errors; unexpected handler exceptions are reported as a
   * tool-level `isError: true` result per the MCP spec.
   */
  async call(name: string, args: unknown, ctx: ToolContext): Promise<ToolCallResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new McpError(ErrorCodes.InvalidParams, `Unknown tool: ${name}`);
    }
    const input = validateToolInput(tool, args);
    try {
      const out = await tool.handler(input, ctx);
      return toToolCallResult(out);
    } catch (err) {
      if (err instanceof McpError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text", text: `Tool '${name}' failed: ${message}` }],
        isError: true,
      };
    }
  }
}

/* ------------------------------------------------------------------ */
/* Prompts                                                             */
/* ------------------------------------------------------------------ */

export interface PromptArgument {
  name: string;
  description?: string;
  required?: boolean;
}

export interface PromptMessage {
  role: "user" | "assistant";
  content: TextContent;
}

export interface PromptResult {
  description?: string;
  messages: PromptMessage[];
}

export interface PromptDefinition {
  name: string;
  title?: string;
  description?: string;
  arguments?: PromptArgument[];
  handler: (
    args: Record<string, string>,
    ctx: ToolContext,
  ) => Promise<PromptResult | string> | PromptResult | string;
}

export function textPrompt(text: string, description?: string): PromptResult {
  return {
    ...(description ? { description } : {}),
    messages: [{ role: "user", content: { type: "text", text } }],
  };
}

export class PromptRegistry {
  private readonly prompts = new Map<string, PromptDefinition>();

  register(prompt: PromptDefinition): this {
    if (this.prompts.has(prompt.name)) {
      throw new Error(`Duplicate prompt registration: ${prompt.name}`);
    }
    this.prompts.set(prompt.name, prompt);
    return this;
  }

  list(): Array<Record<string, unknown>> {
    return [...this.prompts.values()].map((p) => ({
      name: p.name,
      ...(p.title ? { title: p.title } : {}),
      ...(p.description ? { description: p.description } : {}),
      ...(p.arguments ? { arguments: p.arguments } : {}),
    }));
  }

  async get(
    name: string,
    args: Record<string, string>,
    ctx: ToolContext,
  ): Promise<PromptResult> {
    const prompt = this.prompts.get(name);
    if (!prompt) {
      throw new McpError(ErrorCodes.InvalidParams, `Unknown prompt: ${name}`);
    }
    for (const arg of prompt.arguments ?? []) {
      if (arg.required && args[arg.name] === undefined) {
        throw new McpError(
          ErrorCodes.InvalidParams,
          `Prompt '${name}' is missing required argument '${arg.name}'`,
        );
      }
    }
    const out = await prompt.handler(args, ctx);
    return typeof out === "string" ? textPrompt(out) : out;
  }
}

/* ------------------------------------------------------------------ */
/* Resources                                                           */
/* ------------------------------------------------------------------ */

export interface ResourceContent {
  uri: string;
  mimeType?: string;
  text?: string;
  blob?: string;
}

export interface ResourceDefinition {
  uri: string;
  name: string;
  title?: string;
  description?: string;
  mimeType?: string;
  handler: (ctx: ToolContext) => Promise<ResourceContent[]> | ResourceContent[];
}

export class ResourceRegistry {
  private readonly resources = new Map<string, ResourceDefinition>();

  register(resource: ResourceDefinition): this {
    if (this.resources.has(resource.uri)) {
      throw new Error(`Duplicate resource registration: ${resource.uri}`);
    }
    this.resources.set(resource.uri, resource);
    return this;
  }

  list(): Array<Record<string, unknown>> {
    return [...this.resources.values()].map((r) => ({
      uri: r.uri,
      name: r.name,
      ...(r.title ? { title: r.title } : {}),
      ...(r.description ? { description: r.description } : {}),
      ...(r.mimeType ? { mimeType: r.mimeType } : {}),
    }));
  }

  async read(uri: string, ctx: ToolContext): Promise<{ contents: ResourceContent[] }> {
    const resource = this.resources.get(uri);
    if (!resource) {
      throw new McpError(ErrorCodes.ResourceNotFound, `Resource not found: ${uri}`);
    }
    return { contents: await resource.handler(ctx) };
  }
}
