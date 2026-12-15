import { describe, expect, it } from "vitest";
import { callApp, INITIALIZE_BODY, jsonPost, makeApp, SseReader } from "./helpers";
import type { McpApp } from "../src/factory";
import { EventLog } from "../src/session/session";

async function initializeJson(app: McpApp): Promise<{ sessionId: string; body: any }> {
  const res = await callApp(app, "/mcp", jsonPost(INITIALIZE_BODY, { accept: "application/json" }));
  expect(res.status).toBe(200);
  const sessionId = res.headers.get("mcp-session-id");
  expect(sessionId).toBeTruthy();
  return { sessionId: sessionId!, body: await res.json() };
}

describe("Streamable HTTP transport (JSON response mode)", () => {
  it("runs the full session lifecycle", async () => {
    const app = makeApp({ MCP_STREAMABLE_MODE: "json" });
    const { sessionId, body } = await initializeJson(app);
    expect(body.result.protocolVersion).toBe("2025-03-26");

    const auth = { "mcp-session-id": sessionId, accept: "application/json" };

    // Missing session header after initialize -> 400
    const missing = await callApp(
      app,
      "/mcp",
      jsonPost({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { accept: "application/json" }),
    );
    expect(missing.status).toBe(400);

    // Unknown session -> 404
    const unknown = await callApp(
      app,
      "/mcp",
      jsonPost({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { ...auth, "mcp-session-id": "nope" }),
    );
    expect(unknown.status).toBe(404);

    // notifications/initialized -> 202
    const notif = await callApp(
      app,
      "/mcp",
      jsonPost({ jsonrpc: "2.0", method: "notifications/initialized" }, auth),
    );
    expect(notif.status).toBe(202);

    // tools/call works with the session header
    const call = await callApp(
      app,
      "/mcp",
      jsonPost(
        { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo", arguments: { message: "halo" } } },
        auth,
      ),
    );
    expect(call.status).toBe(200);
    const callBody = await call.json();
    expect(JSON.stringify(callBody)).toContain("halo");

    // Unsupported MCP-Protocol-Version header -> 400
    const badVersion = await callApp(
      app,
      "/mcp",
      jsonPost({ jsonrpc: "2.0", id: 4, method: "tools/list" }, { ...auth, "mcp-protocol-version": "1970-01-01" }),
    );
    expect(badVersion.status).toBe(400);

    // GET stream without text/event-stream Accept -> 406
    const getNoStream = await callApp(app, "/mcp", {
      method: "GET",
      headers: { ...auth, accept: "application/json" },
    });
    expect(getNoStream.status).toBe(406);

    // DELETE terminates the session -> subsequent calls 404
    const del = await callApp(app, "/mcp", { method: "DELETE", headers: auth });
    expect(del.status).toBe(204);
    const afterDelete = await callApp(
      app,
      "/mcp",
      jsonPost({ jsonrpc: "2.0", id: 5, method: "tools/list" }, auth),
    );
    expect(afterDelete.status).toBe(404);
  });

  it("rejects non-JSON bodies and wrong content types", async () => {
    const app = makeApp({ MCP_STREAMABLE_MODE: "json" });
    const badJson = await callApp(app, "/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: "{not json",
    });
    expect(badJson.status).toBe(400);
    expect(((await badJson.json()) as any).error.code).toBe(-32700);

    const wrongType = await callApp(app, "/mcp", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "{}",
    });
    expect(wrongType.status).toBe(415);
  });

  it("broadcasts progress notifications to a live GET stream (JSON mode)", async () => {
    const app = makeApp({ MCP_STREAMABLE_MODE: "json" });
    const { sessionId } = await initializeJson(app);
    const auth = { "mcp-session-id": sessionId };

    const getRes = await callApp(app, "/mcp", {
      method: "GET",
      headers: { ...auth, accept: "text/event-stream" },
    });
    expect(getRes.status).toBe(200);
    const reader = new SseReader(getRes);
    try {
      // NOTE: in JSON response mode the initialize response was a plain
      // JSON body, not an SSE event, so nothing is replayed here — the GET
      // stream only carries live server notifications from now on.

      const callRes = await callApp(
        app,
        "/mcp",
        jsonPost(
          {
            jsonrpc: "2.0",
            id: 9,
            method: "tools/call",
            params: { name: "add", arguments: { a: 1, b: 2 }, _meta: { progressToken: "p1" } },
          },
          { ...auth, accept: "application/json" },
        ),
      );
      expect(callRes.status).toBe(200);

      const text = await reader.until("notifications/progress");
      expect(text).toContain('"progressToken":"p1"');
    } finally {
      await reader.close();
    }
  });
});

describe("EventLog.since (resumability opt-in semantics)", () => {
  it("replays nothing without Last-Event-ID, and only newer events with one", () => {
    const log = new EventLog(10);
    log.append("a");
    log.append("b");
    log.append("c");
    expect(log.since(null)).toEqual([]);
    expect(log.since(undefined)).toEqual([]);
    expect(log.since("")).toEqual([]);
    expect(log.since("not-a-number")).toEqual([]);
    expect(log.since("0").map((e) => e.data)).toEqual(["a", "b", "c"]);
    expect(log.since("2").map((e) => e.data)).toEqual(["c"]);
  });
});

describe("Streamable HTTP transport (SSE response mode + resumability)", () => {
  it("streams the initialize response as SSE when the client accepts it", async () => {
    const app = makeApp({}); // default: sse-if-accepted
    const res = await callApp(
      app,
      "/mcp",
      jsonPost(INITIALIZE_BODY, { accept: "application/json, text/event-stream" }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const sessionId = res.headers.get("mcp-session-id");
    expect(sessionId).toBeTruthy();
    const text = await res.text();
    expect(text).toContain("2025-03-26");
    expect(text).toMatch(/^id: 1\n/m);

    // A tools/call with progress over SSE, then replay via Last-Event-ID.
    const callRes = await callApp(
      app,
      "/mcp",
      jsonPost(
        {
          jsonrpc: "2.0",
          id: 10,
          method: "tools/call",
          params: {
            name: "svg_validate",
            arguments: { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><title>x</title></svg>' },
            _meta: { progressToken: "v1" },
          },
        },
        { "mcp-session-id": sessionId!, accept: "text/event-stream" },
      ),
    );
    expect(callRes.headers.get("content-type")).toContain("text/event-stream");
    const callText = await callRes.text();
    expect(callText).toContain("notifications/progress");
    // jsonResult() pretty-prints and the outer JSON escapes its quotes,
    // hence the \"valid\": true shape in the raw SSE text.
    expect(callText).toContain('\\"valid\\": true');

    // Events so far: 1=initialize result, 2=progress(50), 3=progress(100), 4=result.
    // Reconnecting with Last-Event-ID: 2 must replay only events 3 and 4.
    const getRes = await callApp(app, "/mcp", {
      method: "GET",
      headers: {
        "mcp-session-id": sessionId!,
        accept: "text/event-stream",
        "last-event-id": "2",
      },
    });
    expect(getRes.status).toBe(200);
    const reader = new SseReader(getRes);
    try {
      const replayed = await reader.until('\\"valid\\": true');
      expect(replayed).toContain('"progress":100');
      expect(replayed).not.toContain('"progress":50');
      expect(replayed).toContain("id: 4");
    } finally {
      await reader.close();
    }
  });
});
