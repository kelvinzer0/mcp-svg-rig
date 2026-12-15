import { describe, expect, it, vi } from "vitest";
import { configFromEnv } from "../src/config";
import { createMcpServer } from "../src/factory";
import type { McpServer, ServerContext } from "../src/mcp/server";

function makeServer(): { server: McpServer; notifications: Array<{ method: string; params: unknown }> } {
  const notifications: Array<{ method: string; params: unknown }> = [];
  const server = createMcpServer(configFromEnv({}));
  return { server, notifications };
}

function makeCtx(notifications: Array<{ method: string; params: unknown }>): ServerContext {
  return {
    sessionId: "test-session",
    protocolVersion: "2025-06-18",
    sendNotification: (method, params) => {
      notifications.push({ method, params });
    },
  };
}

const rpc = (id: number, method: string, params?: unknown) => ({
  jsonrpc: "2.0",
  id,
  method,
  ...(params !== undefined ? { params } : {}),
});

describe("McpServer core", () => {
  it("negotiates a supported requested protocol version", async () => {
    const { server, notifications } = makeServer();
    const ctx = makeCtx(notifications);
    const res = await server.handle(
      rpc(1, "initialize", {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "t", version: "1" },
      }),
      ctx,
    );
    expect(res).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: { protocolVersion: "2025-03-26", serverInfo: { name: "mcp-svg-rig" } },
    });
    expect(ctx.protocolVersion).toBe("2025-03-26");
    expect(ctx.clientInfo).toEqual({ name: "t", version: "1" });
  });

  it("falls back to the latest version for unsupported requests", async () => {
    const { server, notifications } = makeServer();
    const res = await server.handle(
      rpc(1, "initialize", { protocolVersion: "1999-01-01", capabilities: {} }),
      makeCtx(notifications),
    );
    expect(res).toMatchObject({ result: { protocolVersion: "2025-06-18" } });
  });

  it("lists tools including svg and rig tools", async () => {
    const { server, notifications } = makeServer();
    const res = (await server.handle(rpc(2, "tools/list"), makeCtx(notifications))) as {
      result: { tools: Array<{ name: string }> };
    };
    const names = res.result.tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(["echo", "add", "svg_info", "svg_validate", "svg_sanitize", "rig_list", "rig_get_datasheet", "rig_validate_pose", "rig_pose_transforms"]),
    );
  });

  it("calls tools and maps handler errors to isError results", async () => {
    const { server, notifications } = makeServer();
    const res = (await server.handle(
      rpc(3, "tools/call", { name: "add", arguments: { a: 2, b: 3 } }),
      makeCtx(notifications),
    )) as { result: { content: Array<{ text: string }> } };
    expect(res.result.content[0]!.text).toContain('"result": 5');

    // svg_info on non-SVG input -> JSON-RPC InvalidParams error
    const bad = (await server.handle(
      rpc(4, "tools/call", { name: "svg_info", arguments: { svg: "<div/>" } }),
      makeCtx(notifications),
    )) as { error: { code: number } };
    expect(bad.error.code).toBe(-32602);
  });

  it("returns MethodNotFound for unknown methods and null for notifications", async () => {
    const { server, notifications } = makeServer();
    const res = (await server.handle(rpc(5, "nope/nope"), makeCtx(notifications))) as {
      error: { code: number };
    };
    expect(res.error.code).toBe(-32601);

    const ctx = makeCtx(notifications);
    ctx.onInitialized = vi.fn();
    const notifRes = await server.handle(
      { jsonrpc: "2.0", method: "notifications/initialized" },
      ctx,
    );
    expect(notifRes).toBeNull();
    expect(ctx.onInitialized).toHaveBeenCalled();
  });

  it("validates tool arguments (missing required)", async () => {
    const { server, notifications } = makeServer();
    const res = (await server.handle(
      rpc(6, "tools/call", { name: "echo", arguments: {} }),
      makeCtx(notifications),
    )) as { error: { code: number; message: string } };
    expect(res.error.code).toBe(-32602);
    expect(res.error.message).toContain("message");
  });

  it("serves prompts and resources, incl. rig datasheets", async () => {
    const { server, notifications } = makeServer();
    const ctx = makeCtx(notifications);

    const prompt = (await server.handle(
      rpc(7, "prompts/get", { name: "svg_review", arguments: { svg: "<svg/>" } }),
      ctx,
    )) as { result: { messages: Array<{ content: { text: string } }> } };
    expect(prompt.result.messages[0]!.content.text).toContain("<svg/>");

    const resource = (await server.handle(
      rpc(8, "resources/read", { uri: "rig://datasheets/rig-kepala" }),
      ctx,
    )) as { result: { contents: Array<{ text: string }> } };
    expect(resource.result.contents[0]!.text).toContain('"leher"');
    expect(resource.result.contents[0]!.text).toContain("rig-kepala");

    const missing = (await server.handle(
      rpc(9, "resources/read", { uri: "rig://datasheets/nope" }),
      ctx,
    )) as { error: { code: number } };
    expect(missing.error.code).toBe(-32002);
  });

  it("generates rig transforms through tools/call", async () => {
    const { server, notifications } = makeServer();
    const res = (await server.handle(
      rpc(10, "tools/call", {
        name: "rig_pose_transforms",
        arguments: { rigId: "panggung-rig-anti-pretel", values: { tanganKiri: 90 } },
      }),
      makeCtx(notifications),
    )) as { result: { content: Array<{ text: string }> } };
    expect(res.result.content[0]!.text).toContain("translate(-22 -72) rotate(90)");
  });
});
