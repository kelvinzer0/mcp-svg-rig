import { defineTool, jsonResult, textResult, type ToolRegistry } from "../mcp/registry";

/**
 * Example tool module. Copy this file to add a new plugin: export a
 * `register*Tools(registry)` function and wire it in `src/tools/index.ts`.
 */
export function registerExampleTools(registry: ToolRegistry): void {
  registry.register(
    defineTool<{ message: string; uppercase?: boolean }>({
      name: "echo",
      title: "Echo",
      description: "Echo back a message, optionally upper-cased.",
      inputSchema: {
        type: "object",
        properties: {
          message: { type: "string", description: "Message to echo back" },
          uppercase: { type: "boolean", description: "Upper-case the message" },
        },
        required: ["message"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      handler: ({ message, uppercase }) =>
        textResult(uppercase ? message.toUpperCase() : message),
    }),
  );

  registry.register(
    defineTool<{ a: number; b: number }>({
      name: "add",
      title: "Add numbers",
      description: "Add two numbers and return the sum.",
      inputSchema: {
        type: "object",
        properties: {
          a: { type: "number" },
          b: { type: "number" },
        },
        required: ["a", "b"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      handler: async ({ a, b }, ctx) => {
        await ctx.sendProgress(50, 100, "adding");
        await ctx.sendProgress(100, 100, "done");
        return jsonResult({ a, b, result: a + b });
      },
    }),
  );

  registry.register(
    defineTool({
      name: "current_time",
      title: "Current time",
      description: "Return the current UTC time as an ISO-8601 string.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, idempotentHint: false },
      handler: () => jsonResult({ now: new Date().toISOString(), timezone: "UTC" }),
    }),
  );
}
