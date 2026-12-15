import { describe, expect, it, vi } from "vitest";
import { configFromEnv } from "../src/config";
import { DurableSessionHost } from "../src/durable/SessionDO";
import { createAppWithSessionHost } from "../src/factory";
import { McpSession } from "../src/session/session";
import { handleMcpRequest } from "../src/transport/handler";
import { INITIALIZE_BODY, jsonPost } from "./helpers";

/**
 * Regression tests for Durable-Object session semantics: a DO addressed by
 * an unknown session id exists (with a placeholder session object) before
 * any initialize — that must still look like "session not found", and a
 * deleted session must stay deleted.
 */
describe("DurableSessionHost gating", () => {
  function makeHost() {
    const session = new McpSession("sess-1");
    const onDelete = vi.fn(() => session.reset());
    const host = new DurableSessionHost(session, onDelete);
    return { session, host, onDelete };
  }

  it("does not report an unestablished placeholder session", () => {
    const { host } = makeHost();
    expect(host.getSession("sess-1")).toBeUndefined();
    expect(host.getSession("other")).toBeUndefined();

    const created = host.createSession("sess-1");
    expect(created.established).toBe(true);
    expect(host.getSession("sess-1")).toBe(created);
  });

  it("streamable transport: unknown/unestablished -> 404, missing header -> 400, deleted -> 404", async () => {
    const { session, host } = makeHost();
    const app = createAppWithSessionHost(configFromEnv({ MCP_STREAMABLE_MODE: "json" }), host);
    const toolsList = { jsonrpc: "2.0", id: 2, method: "tools/list" };

    // Presented id matches the placeholder DO session, but initialize never happened.
    const unestablished = await handleMcpRequest(
      new Request("http://x.test/mcp", jsonPost(toolsList, { "mcp-session-id": "sess-1" })),
      app,
    );
    expect(unestablished.status).toBe(404);

    // Router-forced id (DO mode generates one for header-less requests) must
    // not substitute for the client presenting Mcp-Session-Id.
    const missingHeader = await handleMcpRequest(
      new Request("http://x.test/mcp", jsonPost(toolsList)),
      app,
      { forcedSessionId: "sess-1" },
    );
    expect(missingHeader.status).toBe(400);

    // initialize establishes the session under the forced id.
    const init = await handleMcpRequest(
      new Request("http://x.test/mcp", jsonPost(INITIALIZE_BODY, { accept: "application/json" })),
      app,
      { forcedSessionId: "sess-1" },
    );
    expect(init.status).toBe(200);
    expect(init.headers.get("mcp-session-id")).toBe("sess-1");
    expect(session.established).toBe(true);

    const ok = await handleMcpRequest(
      new Request(
        "http://x.test/mcp",
        jsonPost(toolsList, { "mcp-session-id": "sess-1", accept: "application/json" }),
      ),
      app,
    );
    expect(ok.status).toBe(200);

    // DELETE terminates: same id must 404 afterwards, not resurrect.
    const del = await handleMcpRequest(
      new Request("http://x.test/mcp", {
        method: "DELETE",
        headers: { "mcp-session-id": "sess-1" },
      }),
      app,
    );
    expect(del.status).toBe(204);
    expect(session.established).toBe(false);

    const afterDelete = await handleMcpRequest(
      new Request("http://x.test/mcp", jsonPost(toolsList, { "mcp-session-id": "sess-1" })),
      app,
    );
    expect(afterDelete.status).toBe(404);
  });
});
