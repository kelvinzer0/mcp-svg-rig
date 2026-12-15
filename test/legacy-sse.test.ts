import { describe, expect, it } from "vitest";
import { callApp, jsonPost, makeApp, SseReader } from "./helpers";

describe("Legacy SSE transport (2024-11-05)", () => {
  it("handshakes over /sse + /messages and cleans up on disconnect", async () => {
    const app = makeApp({ MCP_STREAMABLE_MODE: "json" });

    const sseRes = await callApp(app, "/sse", {
      method: "GET",
      headers: { accept: "text/event-stream" },
    });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get("content-type")).toContain("text/event-stream");

    const reader = new SseReader(sseRes);
    let sessionId: string | undefined;
    try {
      const first = await reader.until("event: endpoint");
      sessionId = first.match(/sessionId=([0-9a-f-]+)/)?.[1];
      expect(sessionId).toBeTruthy();
      const messagesPath = `/messages?sessionId=${sessionId}`;

      // initialize -> 202, response arrives on the SSE stream
      const initRes = await callApp(
        app,
        messagesPath,
        jsonPost({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2024-11-05",
            capabilities: {},
            clientInfo: { name: "legacy-test", version: "0" },
          },
        }),
      );
      expect(initRes.status).toBe(202);
      await reader.until('"protocolVersion":"2024-11-05"');

      // notifications/initialized -> 202, no stream event expected
      const notifRes = await callApp(
        app,
        messagesPath,
        jsonPost({ jsonrpc: "2.0", method: "notifications/initialized" }),
      );
      expect(notifRes.status).toBe(202);

      // tools/call -> 202, result on the SSE stream
      const callRes = await callApp(
        app,
        messagesPath,
        jsonPost({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "echo", arguments: { message: "halo-dunia-legacy" } },
        }),
      );
      expect(callRes.status).toBe(202);
      const text = await reader.until("halo-dunia-legacy");
      expect(text).toContain('"id":2');
    } finally {
      await reader.close();
    }

    // Give the stream cancel handler a tick, then the session must be gone:
    // disconnecting the SSE stream terminates it (legacy transport rule).
    await new Promise((r) => setTimeout(r, 50));
    expect(sessionId).toBeTruthy();
    const gone = await callApp(
      app,
      `/messages?sessionId=${sessionId}`,
      jsonPost({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
    );
    expect(gone.status).toBe(404);

    const orphan = await callApp(
      app,
      "/messages?sessionId=00000000-0000-0000-0000-000000000000",
      jsonPost({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
    );
    expect(orphan.status).toBe(404);

    const noParam = await callApp(app, "/messages", jsonPost({ jsonrpc: "2.0", id: 3, method: "tools/list" }));
    expect(noParam.status).toBe(400);
  });

  it("rejects GET /sse without an SSE Accept header", async () => {
    const app = makeApp({ MCP_STREAMABLE_MODE: "json" });
    const res = await callApp(app, "/sse", {
      method: "GET",
      headers: { accept: "application/json" },
    });
    expect(res.status).toBe(406);
  });
});
