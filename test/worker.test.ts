import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { INITIALIZE_BODY, jsonPost } from "./helpers";

/**
 * Worker-entry tests run in the in-memory fallback mode (no MCP_SESSION
 * binding), which is also what `wrangler dev` uses locally if the binding
 * is removed. The Durable Object path runs the same transport handlers.
 */
describe("Worker entry (fallback mode)", () => {
  it("serves /health with transport info", async () => {
    const res = await worker.fetch(new Request("http://x.test/health"), {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.status).toBe("ok");
    expect(body.transports.streamableHttp).toBe("/mcp");
    expect(body.durableObjectSessions).toBe(false);
  });

  it("handles a Streamable HTTP initialize end-to-end (JSON mode)", async () => {
    const req = new Request("http://x.test/mcp", {
      ...jsonPost(INITIALIZE_BODY, { accept: "application/json" }),
    });
    const res = await worker.fetch(req, {});
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("mcp-session-id")).toBeTruthy();
    const body = (await res.json()) as any;
    expect(body.result.protocolVersion).toBe("2025-03-26");
  });

  it("returns 404 for unknown paths", async () => {
    const res = await worker.fetch(new Request("http://x.test/nope"), {});
    expect(res.status).toBe(404);
  });

  it("enforces the optional shared-secret auth hook", async () => {
    const env = { MCP_AUTH_TOKEN: "secret123" };
    const unauthorized = await worker.fetch(new Request("http://x.test/health"), env);
    // /health is intentionally public; MCP paths are gated.
    expect(unauthorized.status).toBe(200);

    const req = new Request("http://x.test/mcp", {
      ...jsonPost(INITIALIZE_BODY, { accept: "application/json" }),
    });
    const blocked = await worker.fetch(req, env);
    expect(blocked.status).toBe(401);

    const allowedReq = new Request("http://x.test/mcp", {
      ...jsonPost(INITIALIZE_BODY, {
        accept: "application/json",
        authorization: "Bearer secret123",
      }),
    });
    const allowed = await worker.fetch(allowedReq, env);
    expect(allowed.status).toBe(200);
  });
});
