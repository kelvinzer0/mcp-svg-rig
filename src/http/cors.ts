import type { AppConfig } from "../config";

/** Headers a browser-based MCP client needs to talk to /mcp and /sse. */
const ALLOWED_METHODS = "GET, POST, DELETE, OPTIONS";
const ALLOWED_HEADERS =
  "Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID";
const EXPOSED_HEADERS = "Mcp-Session-Id, MCP-Protocol-Version";

export function isOriginAllowed(request: Request, config: AppConfig): boolean {
  if (config.corsOrigins.includes("*")) return true;
  const origin = request.headers.get("origin");
  if (!origin) return true; // non-browser client: no Origin to validate
  return config.corsOrigins.includes(origin);
}

export function corsHeaders(request: Request, config: AppConfig): Headers {
  const headers = new Headers();
  const origin = request.headers.get("origin");
  if (config.corsOrigins.includes("*")) {
    headers.set("Access-Control-Allow-Origin", "*");
  } else if (origin && config.corsOrigins.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.append("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
  headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
  headers.set("Access-Control-Expose-Headers", EXPOSED_HEADERS);
  headers.set("Access-Control-Max-Age", "86400");
  return headers;
}

/** Attach CORS headers to an existing response, preserving status/body/headers. */
export function withCors(response: Response, request: Request, config: AppConfig): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of corsHeaders(request, config)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function handlePreflight(request: Request, config: AppConfig): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request, config) });
}
