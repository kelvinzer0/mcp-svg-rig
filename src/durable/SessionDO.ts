import { DurableObject } from "cloudflare:workers";
import { configFromEnv, type AppConfig, type WorkerEnv } from "../config";
import { createAppWithSessionHost, type McpApp } from "../factory";
import { handleMcpRequest } from "../transport/handler";
import {
  McpSession,
  type SessionHost,
  type StoredSseEvent,
} from "../session/session";
import type { ClientInfo } from "../mcp/types";

/**
 * One Durable Object instance == one MCP session (named by session id via
 * `MCP_SESSION.getByName(sessionId)` in the Worker entry).
 *
 * Why a Durable Object? SSE streams and session state must live somewhere
 * stable: Workers are ephemeral isolates, so without a DO each request/SSE
 * connection could land on a different isolate and lose its session. The DO
 * is the single-threaded owner of its session and its live stream
 * controllers, and persists metadata + the resumability event log to SQLite
 * storage so a client can reconnect (possibly after the DO was evicted) and
 * replay missed events with `Last-Event-ID`.
 *
 * The DO itself is deliberately thin: all protocol/transport logic lives in
 * the modular transport + server layers. This class only adapts storage.
 */

const PLACEHOLDER_ID = "pending-session";

/** SessionHost backed by the single McpSession owned by this DO. */
export class DurableSessionHost implements SessionHost {
  constructor(
    readonly session: McpSession,
    private readonly onDelete: () => void,
  ) {}

  getSession(id: string): McpSession | undefined {
    // A freshly-addressed DO (unknown session id routed here, or a session
    // that was deleted) holds a placeholder session object. It must not be
    // reported as an existing session until `initialize` establishes it —
    // otherwise unknown/expired ids would incorrectly succeed.
    if (id !== this.session.id || !this.session.established) return undefined;
    return this.session;
  }

  createSession(id?: string): McpSession {
    // DOs are addressed by name == session id, so an id mismatch only
    // happens for the placeholder id before the router forwards one.
    if (id) this.session.id = id;
    this.session.established = true;
    this.session.onChange?.();
    return this.session;
  }

  deleteSession(id: string): void {
    if (id !== this.session.id) return;
    this.onDelete();
  }
}

export class SessionDO extends DurableObject<WorkerEnv> {
  private readonly config: AppConfig;
  private readonly session: McpSession;
  private readonly app: McpApp;

  constructor(ctx: DurableObjectState, env: WorkerEnv) {
    super(ctx, env);
    this.config = configFromEnv(env);

    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS mcp_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
    );
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS mcp_events (seq INTEGER PRIMARY KEY, event TEXT, data TEXT NOT NULL, ts INTEGER NOT NULL)",
    );

    const initialId = ctx.id.name ?? PLACEHOLDER_ID;
    this.session = new McpSession(initialId, {
      maxStoredEvents: this.config.maxStoredEvents,
    });

    const host = new DurableSessionHost(this.session, () => this.clearStoredSession());
    this.app = createAppWithSessionHost(this.config, host);

    // Persistence hooks (assigned once; reset() keeps them).
    this.session.onChange = () => this.persistMeta();
    this.session.eventLog.onAppend = (event) => this.persistEvent(event);

    this.loadFromStorage();
  }

  async fetch(request: Request): Promise<Response> {
    // The Worker router forwards the target session id explicitly; adopt it
    // when this DO was addressed without a name (getByName normally sets it).
    const forwardedId = request.headers.get("x-mcp-session-id");
    if (forwardedId && this.session.id === PLACEHOLDER_ID) {
      this.session.id = forwardedId;
    }
    return handleMcpRequest(request, this.app, {
      forcedSessionId: forwardedId ?? this.session.id,
    });
  }

  /* ----------------------------- storage ----------------------------- */

  private persistMeta(): void {
    const rows: Array<[string, string]> = [
      ["id", this.session.id],
      ["createdAt", String(this.session.createdAt)],
      ["protocolVersion", this.session.protocolVersion],
      ["established", this.session.established ? "1" : "0"],
      ["initialized", this.session.initialized ? "1" : "0"],
      ["clientInfo", this.session.clientInfo ? JSON.stringify(this.session.clientInfo) : ""],
    ];
    for (const [key, value] of rows) {
      this.ctx.storage.sql.exec(
        "INSERT INTO mcp_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        key,
        value,
      );
    }
  }

  private persistEvent(event: StoredSseEvent): void {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO mcp_events (seq, event, data, ts) VALUES (?, ?, ?, ?)",
      event.seq,
      event.event ?? null,
      event.data,
      event.timestamp,
    );
    // Keep the stored log bounded, mirroring the in-memory cap.
    this.ctx.storage.sql.exec(
      "DELETE FROM mcp_events WHERE seq <= ?",
      event.seq - this.config.maxStoredEvents,
    );
  }

  private loadFromStorage(): void {
    const meta = new Map<string, string>();
    for (const row of this.ctx.storage.sql.exec<{ key: string; value: string }>(
      "SELECT key, value FROM mcp_meta",
    ).toArray()) {
      meta.set(row.key, row.value);
    }
    if (meta.size > 0) {
      // Direct field writes (not setters) so loading doesn't re-persist.
      const storedId = meta.get("id");
      if (storedId && this.session.id === PLACEHOLDER_ID) this.session.id = storedId;
      const createdAt = Number(meta.get("createdAt"));
      if (Number.isFinite(createdAt) && createdAt > 0) {
        this.session.createdAt = createdAt;
      }
      const protocolVersion = meta.get("protocolVersion");
      if (protocolVersion) this.session.protocolVersion = protocolVersion;
      if (meta.get("established") === "1") this.session.established = true;
      if (meta.get("initialized") === "1") this.session.initialized = true;
      const clientInfo = meta.get("clientInfo");
      if (clientInfo) {
        try {
          this.session.clientInfo = JSON.parse(clientInfo) as ClientInfo;
        } catch {
          /* corrupted meta: ignore */
        }
      }
    }

    const events = this.ctx.storage.sql
      .exec<{ seq: number; event: string | null; data: string; ts: number }>(
        "SELECT seq, event, data, ts FROM mcp_events ORDER BY seq ASC",
      )
      .toArray()
      .map(
        (row): StoredSseEvent => ({
          seq: row.seq,
          id: String(row.seq),
          ...(row.event ? { event: row.event } : {}),
          data: row.data,
          timestamp: row.ts,
        }),
      );
    this.session.eventLog.restore(events, events[events.length - 1]?.seq ?? 0);
  }

  private clearStoredSession(): void {
    this.ctx.storage.sql.exec("DELETE FROM mcp_meta");
    this.ctx.storage.sql.exec("DELETE FROM mcp_events");
    this.session.reset();
  }
}
