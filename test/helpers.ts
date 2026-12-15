import { configFromEnv, type WorkerEnv } from "../src/config";
import { createInMemoryApp, type McpApp } from "../src/factory";
import { handleMcpRequest } from "../src/transport/handler";

export function makeApp(env: WorkerEnv = {}): McpApp {
  return createInMemoryApp(configFromEnv(env));
}

export async function callApp(
  app: McpApp,
  path: string,
  init: RequestInit,
): Promise<Response> {
  return handleMcpRequest(new Request(`http://worker.test${path}`, init), app);
}

export function jsonPost(body: unknown, headers: Record<string, string> = {}): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  };
}

/** Incremental SSE reader: accumulate chunks and wait for a needle substring. */
export class SseReader {
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>;
  private readonly decoder = new TextDecoder();
  text = "";

  constructor(response: Response) {
    if (!response.body) throw new Error("Response has no body stream");
    this.reader = response.body.getReader();
  }

  async until(needle: string, timeoutMs = 3000): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    while (!this.text.includes(needle)) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(
          `Timed out waiting for ${JSON.stringify(needle)}; got: ${JSON.stringify(this.text)}`,
        );
      }
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await Promise.race([
          this.reader.read(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("read timeout")), remaining),
          ),
        ]);
      } catch (err) {
        if (err instanceof Error && err.message === "read timeout") {
          throw new Error(
            `Timed out waiting for ${JSON.stringify(needle)}; got: ${JSON.stringify(this.text)}`,
          );
        }
        throw err;
      }
      if (chunk.done) break;
      if (chunk.value) this.text += this.decoder.decode(chunk.value, { stream: true });
    }
    return this.text;
  }

  async close(): Promise<void> {
    try {
      await this.reader.cancel();
    } catch {
      /* already closed */
    }
  }
}

export const INITIALIZE_BODY = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "rig-test-client", version: "0.0.1" },
  },
};
