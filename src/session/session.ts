import { encodeSseEvent, type SseEvent } from "../utils/sse";
import { LATEST_PROTOCOL_VERSION, type ClientInfo } from "../mcp/types";
import { newId } from "../utils/id";

const encoder = new TextEncoder();

/* ------------------------------------------------------------------ */
/* Event log (Streamable HTTP resumability)                            */
/* ------------------------------------------------------------------ */

export interface StoredSseEvent {
  /** Monotonic per-session sequence number; `id` on the wire is String(seq). */
  seq: number;
  id: string;
  event?: string;
  data: string;
  timestamp: number;
}

type EventListener = (event: StoredSseEvent) => void;

/**
 * Bounded append-only log of SSE events for one session. Every event sent
 * over a Streamable HTTP POST stream or GET stream is recorded here so a
 * client that reconnects with `Last-Event-ID` can replay what it missed.
 */
export class EventLog {
  private events: StoredSseEvent[] = [];
  private seq = 0;
  private readonly listeners = new Set<EventListener>();

  /** Set by the Durable Object host to persist each appended event. */
  onAppend?: (event: StoredSseEvent) => void;

  constructor(private readonly maxEvents: number = 1000) {}

  append(data: string, event?: string, opts?: { notify?: boolean }): StoredSseEvent {
    const seq = ++this.seq;
    const stored: StoredSseEvent = {
      seq,
      id: String(seq),
      ...(event ? { event } : {}),
      data,
      timestamp: Date.now(),
    };
    this.events.push(stored);
    while (this.events.length > this.maxEvents) this.events.shift();
    this.onAppend?.(stored);
    if (opts?.notify !== false) {
      for (const listener of [...this.listeners]) {
        try {
          listener(stored);
        } catch {
          this.listeners.delete(listener);
        }
      }
    }
    return stored;
  }

  /**
   * Events after `lastEventId` — replay is strictly opt-in via the client's
   * `Last-Event-ID` header (Streamable HTTP resumability). A fresh GET
   * stream without that header carries live events only: replaying past
   * POST responses there would deliver duplicates with request ids the
   * client no longer knows (observed as "unknown message ID" transport
   * errors in strict clients such as OpenCode's).
   */
  since(lastEventId: string | null | undefined): StoredSseEvent[] {
    if (!lastEventId) return [];
    const after = Number.parseInt(lastEventId, 10);
    if (!Number.isFinite(after)) return [];
    return this.events.filter((e) => e.seq > after);
  }

  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  get size(): number {
    return this.events.length;
  }

  get currentSeq(): number {
    return this.seq;
  }

  /** Restore from durable storage (used by the Durable Object host on wake-up). */
  restore(events: StoredSseEvent[], maxSeq: number): void {
    this.events = [...events].sort((a, b) => a.seq - b.seq);
    while (this.events.length > this.maxEvents) this.events.shift();
    this.seq = Math.max(maxSeq, this.events[this.events.length - 1]?.seq ?? 0);
  }

  clear(): void {
    this.events = [];
    this.seq = 0;
    this.listeners.clear();
  }
}

/* ------------------------------------------------------------------ */
/* Session                                                             */
/* ------------------------------------------------------------------ */

export interface SessionOptions {
  protocolVersion?: string;
  maxStoredEvents?: number;
  createdAt?: number;
  /**
   * Whether this session was actually established (created via `initialize`
   * on Streamable HTTP, or via `GET /sse` on the legacy transport) as opposed
   * to merely being a fresh placeholder object. The Durable Object host
   * starts unestablished: routing an unknown session id creates the DO (and
   * this object) on demand, but lookups must still report "not found" until
   * an initialize actually establishes it.
   */
  established?: boolean;
}

export class McpSession {
  id: string;
  protocolVersion: string;
  clientInfo?: ClientInfo;
  initialized: boolean;
  /** Mutable so the Durable Object host can restore it from storage on wake-up. */
  createdAt: number;
  /** See `SessionOptions.established`. */
  established: boolean;
  readonly eventLog: EventLog;

  /** Live legacy-SSE controller (at most one GET /sse stream per session). */
  legacyController: ReadableStreamDefaultController<Uint8Array> | null = null;

  /** Set by the Durable Object host to persist session metadata changes. */
  onChange?: () => void;

  constructor(id: string, opts: SessionOptions = {}) {
    this.id = id;
    this.protocolVersion = opts.protocolVersion ?? LATEST_PROTOCOL_VERSION;
    this.initialized = false;
    this.createdAt = opts.createdAt ?? Date.now();
    this.established = opts.established ?? false;
    this.eventLog = new EventLog(opts.maxStoredEvents ?? 1000);
  }

  setProtocolVersion(version: string): void {
    if (this.protocolVersion !== version) {
      this.protocolVersion = version;
      this.onChange?.();
    }
  }

  setClientInfo(clientInfo: ClientInfo | undefined): void {
    if (clientInfo) {
      this.clientInfo = clientInfo;
      this.onChange?.();
    }
  }

  markInitialized(): void {
    if (!this.initialized) {
      this.initialized = true;
      this.onChange?.();
    }
  }

  isExpired(ttlMs: number, now: number = Date.now()): boolean {
    return ttlMs > 0 && now - this.createdAt > ttlMs;
  }

  /** Enqueue a raw message on the legacy SSE stream (no event log / no ids). */
  sendLegacy(data: string, event?: string): boolean {
    const controller = this.legacyController;
    if (!controller) return false;
    try {
      controller.enqueue(encoder.encode(encodeSseEvent({ data, ...(event ? { event } : {}) })));
      return true;
    } catch {
      this.legacyController = null;
      return false;
    }
  }

  /** Log an event and fan it out to all live Streamable GET stream listeners. */
  broadcast(data: string, event?: string): StoredSseEvent {
    return this.eventLog.append(data, event);
  }

  reset(): void {
    this.protocolVersion = LATEST_PROTOCOL_VERSION;
    this.clientInfo = undefined;
    this.initialized = false;
    this.established = false;
    this.createdAt = Date.now();
    this.legacyController = null;
    this.eventLog.clear();
  }
}

/* ------------------------------------------------------------------ */
/* Session host abstraction                                            */
/* ------------------------------------------------------------------ */

/**
 * How transports look up / create / delete sessions. Two implementations:
 * - `InMemorySessionManager` (local dev, tests, single-isolate fallback)
 * - a Durable-Object-backed host (one DO instance per session, in
 *   `src/durable/SessionDO.ts`)
 * Transports only ever depend on this interface.
 */
export interface SessionHost {
  getSession(id: string): McpSession | undefined;
  createSession(id?: string): McpSession;
  deleteSession(id: string): void;
}

export class InMemorySessionManager implements SessionHost {
  private readonly sessions = new Map<string, McpSession>();

  constructor(private readonly maxStoredEvents: number = 1000) {}

  getSession(id: string): McpSession | undefined {
    return this.sessions.get(id);
  }

  createSession(id: string = newId()): McpSession {
    // The in-memory host only constructs sessions when a transport asks it
    // to establish one (initialize / GET /sse), so they start established.
    const session = new McpSession(id, {
      maxStoredEvents: this.maxStoredEvents,
      established: true,
    });
    this.sessions.set(id, session);
    return session;
  }

  deleteSession(id: string): void {
    this.sessions.delete(id);
  }

  get size(): number {
    return this.sessions.size;
  }

  clear(): void {
    this.sessions.clear();
  }
}

export type { SseEvent };
