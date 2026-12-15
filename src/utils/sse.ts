export interface SseEvent {
  /** Event id (Streamable HTTP resumability). Omitted for legacy SSE. */
  id?: string;
  /** Named event type, e.g. `endpoint` in the legacy SSE transport. */
  event?: string;
  data: string;
}

/** SSE comment line used as a keep-alive heartbeat on long-lived streams. */
export const SSE_HEARTBEAT = ": ping\n\n";

/** Encode one SSE event block per the HTML spec (`data:` lines, blank-line terminator). */
export function encodeSseEvent(event: SseEvent): string {
  let out = "";
  if (event.id !== undefined) out += `id: ${event.id}\n`;
  if (event.event) out += `event: ${event.event}\n`;
  for (const line of event.data.split("\n")) {
    out += `data: ${line}\n`;
  }
  out += "\n";
  return out;
}

/**
 * Parse an `Accept` header into a set of lowercase media types it allows.
 * Parameters (`;q=0.8`, `;charset=...`) are stripped; `q=0` means "not acceptable".
 */
export function parseAcceptHeader(header: string | null | undefined): Set<string> {
  const accepted = new Set<string>();
  if (!header) return accepted;
  for (const part of header.split(",")) {
    const segments = part.split(";").map((s) => s.trim());
    const mediaType = (segments[0] ?? "").toLowerCase();
    if (!mediaType) continue;
    const rejected = segments.some((s) => s.toLowerCase().replace(/\s/g, "") === "q=0");
    if (!rejected) accepted.add(mediaType);
  }
  return accepted;
}

/** Does the request accept the given media type (or `*` / `type/*`)? */
export function acceptsMediaType(request: Request, mediaType: string): boolean {
  const accepted = parseAcceptHeader(request.headers.get("accept"));
  if (accepted.size === 0) return false;
  const [type] = mediaType.split("/");
  return (
    accepted.has(mediaType) || accepted.has("*/*") || accepted.has(`${type}/*`)
  );
}
