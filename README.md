# mcp-svg-rig

MCP (Model Context Protocol) server modular di atas **Cloudflare Workers**, mendukung dua transport:

| Transport | Endpoint | Spec | Cara pakai |
|---|---|---|---|
| **Streamable HTTP** | `POST/GET/DELETE /mcp` | 2025-03-26, 2025-06-18 | Endpoint utama; respons JSON atau SSE stream, session via header `Mcp-Session-Id`, resumability via `Last-Event-ID` |
| **Legacy SSE** | `GET /sse` + `POST /messages?sessionId=…` | 2024-11-05 | Kompatibilitas klien lama; respons selalu lewat SSE stream, POST dijawab `202` |

Stateful session ditangani **Durable Objects** (satu DO per session, bernama session-id): stream SSE yang hidup, metadata sesi, dan event log untuk replay tersimpan di SQLite storage DO. Tanpa binding `MCP_SESSION`, server otomatis jatuh ke mode in-memory per-isolate (cukup untuk dev/test lokal).

Selain transport, repo ini berisi **datasheet rig SVG** (`datashet/*.html`) yang diekstrak menjadi modul data terstruktur dan diekspos sebagai MCP tools/resources: `rig_list`, `rig_get_datasheet`, `rig_validate_pose`, `rig_pose_transforms`, resource `rig://datasheets/...`, dan prompt `rig_buat_pose`.

## Arsitektur modular

Setiap lapisan hanya bergantung pada interface lapisan di bawahnya — ganti transport atau tambah tool tanpa menyentuh lapisan lain.

```
src/
├── index.ts                  Worker entry: health, CORS/preflight, Origin & auth gate,
│                             routing ke DO per-session (atau fallback in-memory)
├── config.ts                 AppConfig dari env WorkerEnv
├── factory.ts                Composition root: rakit McpServer + registries + session host
├── http/
│   ├── cors.ts               CORS headers, origin allowlist
│   └── auth.ts               Auth hook (shared-secret demo; ganti dengan OAuth/JWT di produksi)
├── mcp/                      ── inti protokol, murni & transport-agnostic
│   ├── types.ts              Tipe JSON-RPC/MCP, negosiasi protocol version, guards
│   ├── errors.ts             McpError + error codes (-32601, -32602, -32002, ...)
│   ├── registry.ts           ToolRegistry / PromptRegistry / ResourceRegistry + defineTool()
│   └── server.ts             McpServer: dispatch initialize, tools/*, prompts/*, resources/*, ping
├── transport/                ── hanya bicara HTTP/SSE, tidak tahu soal tools
│   ├── streamable.ts         POST (JSON/SSE response mode), GET stream + replay, DELETE session
│   ├── legacy-sse.ts         GET /sse (event endpoint) + POST /messages
│   └── handler.ts            Dispatcher berdasarkan path
├── session/
│   └── session.ts            McpSession, EventLog (resumability), SessionHost interface,
│                             InMemorySessionManager
├── durable/
│   └── SessionDO.ts          Satu DO = satu session; persist meta + event log ke SQLite
├── rig/                      ── datasheet rig (dari datashet/*.html)
│   ├── types.ts              RigDatasheet / RigParameter / RigPivot / RigShape
│   ├── datasheets.generated.ts  HASIL generate — jangan edit tangan (lihat scripts/)
│   └── registry.ts           RigRegistry: katalog, validasi pose vs range, transform generator
├── tools/                    ── plugin: satu file = satu fitur
│   ├── example.ts            echo, add, current_time
│   ├── svg.ts                svg_info, svg_validate, svg_sanitize + prompt & resource contoh
│   ├── rig.ts                rig_list/get/validate/transforms + prompt & resources datasheet
│   └── index.ts              registerAllTools/Prompts/Resources (titik tambah plugin)
└── utils/                    sse.ts (encodeSseEvent, Accept parsing), id.ts (UUID)
scripts/extract-datasheets.mjs  datashet/*.html -> src/rig/datasheets.generated.ts
datashet/                     5 datasheet rig HTML sumber (kepala, ayam, anjing, kendaraan, panggung)
test/                         server, streamable, legacy-sse, svg-tools, rig, session-host, worker
```

Alur request di produksi:

```
client ──► Worker (index.ts) ──► MCP_SESSION.getByName(sessionId) ──► SessionDO.fetch()
                                                                        │
                                              handleMcpRequest ──► transport ──► McpServer ──► tools
```

`SessionDO` sengaja tipis: ia hanya mengadaptasi storage. Logika protokol yang sama persis dipakai di mode in-memory.

## Menjalankan

```bash
npm install
npm run dev          # wrangler dev  -> http://127.0.0.1:8787  (DO aktif lokal)
npm test             # vitest: 35 test (protokol, kedua transport, resumability, rig, worker)
npm run typecheck
npm run build        # wrangler deploy --dry-run (cek bundling)
npm run deploy       # wrangler deploy
```

`GET /health` mengembalikan info server + transport yang aktif.

### Contoh: Streamable HTTP (mode JSON)

```bash
# 1) initialize — server membalas header Mcp-Session-Id
curl -i -X POST http://localhost:8787/mcp \
  -H 'Content-Type: application/json' -H 'Accept: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize",
       "params":{"protocolVersion":"2025-06-18","capabilities":{},
                 "clientInfo":{"name":"curl","version":"0"}}}'

# 2) pakai session id dari langkah 1 untuk semua request berikutnya
curl -X POST http://localhost:8787/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -H "Mcp-Session-Id: <SID>" \
  -H 'MCP-Protocol-Version: 2025-06-18' \
  -d '{"jsonrpc":"2.0","method":"notifications/initialized"}'

curl -X POST http://localhost:8787/mcp \
  -H 'Content-Type: application/json' -H "Mcp-Session-Id: <SID>" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
```

Aturan sesi (Streamable HTTP): request setelah `initialize` wajib membawa `Mcp-Session-Id` (hilang → `400`, tidak dikenal/kedaluwarsa → `404` agar klien re-initialize). Header `MCP-Protocol-Version` yang tidak didukung → `400`.

### Contoh: mode SSE pada POST

Jika klien mengirim `Accept: text/event-stream`, respons POST dikirim sebagai SSE stream — setiap event punya `id:` monoton per sesi, progress notification (`notifications/progress`, bila klien memberi `_meta.progressToken`) terkirim di stream yang sama, lalu stream ditutup. Event tersimpan di event log: klien yang putus di tengah jalan bisa membuka `GET /mcp` dengan `Last-Event-ID: <id terakhir>` untuk memutar ulang event yang terlewat. Mode ini bisa dimatikan total dengan `MCP_STREAMABLE_MODE=json`.

### Contoh: legacy SSE (2024-11-05)

```bash
curl -N http://localhost:8787/sse -H 'Accept: text/event-stream'
# event pertama:  event: endpoint
#                 data: /messages?sessionId=<SID>
curl -X POST "http://localhost:8787/messages?sessionId=<SID>" \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{...}}'
# -> 202 Accepted; hasil initialize tiba lewat stream /sse di atas
```

Memutus koneksi `/sse` mengakhiri sesi legacy tersebut.

## Tools

| Tool | Fungsi |
|---|---|
| `echo`, `add`, `current_time` | Contoh plugin minimal (`src/tools/example.ts`) |
| `svg_info` | Metadata SVG: viewBox, dimensi, title, hitungan elemen |
| `svg_validate` | Cek tag tak seimbang, viewBox/xmlns/title hilang, `<script>`, handler `on*`, URL `javascript:`, referensi eksternal |
| `svg_sanitize` | Buang `<script>`, atribut `on*`, dan URL `javascript:` (best-effort, bukan sanitizer XML penuh) |
| `rig_list` | Katalog 5 datasheet rig: parameter, mode gerak, sumber file |
| `rig_get_datasheet` | Datasheet lengkap satu rig: semua parameter (range, pivot, target), bentuk SVG, pivot "paku sendi", varian |
| `rig_validate_pose` | Validasi nilai pose terhadap range datasheet (+ nilai hasil clamp) |
| `rig_pose_transforms` | Hasilkan string `translate(x y) rotate(v)` per sendi dari nilai pose |

Resources: `rig://datasheets`, `rig://datasheets/<id>` (JSON), `svg://examples/sample-logo.svg`.
Prompts: `svg_review`, `rig_buat_pose`.

### Datasheet rig (`datashet/`)

Lima file HTML demo adalah sumber kebenaran parameter & bentuk tiap rig. Script `scripts/extract-datasheets.mjs` mem-parsing pola kedua format yang dipakai file-file itu:

- **Rig sendi** (panggung anti-pretel, anjing, ayam): `const J = { nama: [x, y, min, max, 'Label'] }` — `[x,y]` adalah pivot sendi, plus mode dari `gerak`.
- **Rig kontrol** (kepala, kendaraan): `const S = { nama: ['Label', min, max] }`, plus mode dari `M`; kendaraan menyertakan varian Motor/Mobil dengan offset roda.

Setelah mengubah HTML di `datashet/`, jalankan:

```bash
npm run extract:datasheets   # regenerasi src/rig/datasheets.generated.ts (+ test memverifikasi isinya)
```

## Menambah tool baru (plugin)

1. Buat `src/tools/fiturku.ts` yang mengekspor `registerFiturkuTools(registry)` (lihat `example.ts`).
2. Panggil dari `registerAllTools` di `src/tools/index.ts`.
3. Selesai — tools/list, tools/call, validasi argumen dasar (required + tipe primitif), dan error handling sudah ditangani registry/server.

Handler boleh melempar `McpError` untuk error JSON-RPC terkontrol; error tak terduga otomatis menjadi hasil tool `isError: true` sesuai spec MCP. `ctx.sendProgress(p)` mengirim `notifications/progress` bila klien memberi `progressToken`.

## Konfigurasi (env Worker)

| Var | Default | Fungsi |
|---|---|---|
| `ALLOWED_ORIGINS` | `*` | Daftar origin browser yang diizinkan (comma-separated) |
| `MCP_AUTH_TOKEN` | — | Bila diset, wajib `Authorization: Bearer …` (demo shared-secret; lihat catatan keamanan) |
| `MCP_STREAMABLE_MODE` | `sse-if-accepted` | `json` untuk selalu membalas POST `/mcp` dengan JSON |
| `MCP_SESSION_TTL_SECONDS` | `3600` | Kedaluwarsa sesi (lazy check saat request masuk) |
| `MCP_MAX_STORED_EVENTS` | `1000` | Batas event log resumability per sesi |
| `MCP_SERVER_NAME` / `MCP_SERVER_VERSION` | `mcp-svg-rig` / `0.1.0` | Identitas server pada `initialize` |

## Catatan keamanan & keterbatasan

- **Auth adalah seam demo.** `src/http/auth.ts` hanya membandingkan bearer token statis. Untuk produksi, verifikasi OAuth 2.1 access token / JWT di titik itu (signature `authenticate(request, config)` tetap).
- **Origin**: bila `ALLOWED_ORIGINS` diset, request browser dari origin lain ditolak `403` (mitigasi DNS rebinding). Tanpa Origin (klien non-browser) selalu lolos.
- `svg_sanitize` berbasis regex — cocok untuk clean-up ringan, **bukan** sanitizer untuk SVG tak tepercaya. Gunakan parser XML + allowlist di produksi bila perlu.
- Validasi argumen tool bersifat dangkal (required + tipe primitif); pasang validator JSON-Schema penuh di `src/mcp/registry.ts` bila butuh jaminan ketat.
- Batch JSON-RPC diterima demi kompatibilitas klien lama (spec 2025-06-18 men-deprecate-nya).
- Mode in-memory (tanpa binding DO) bersifat per-isolate: sesi hilang saat isolate mati/redeploy. Mode DO menyimpan metadata + event log di SQLite storage sehingga replay tetap bekerja setelah DO bangun dari eviction; stream SSE yang sedang hidup tetap putus bila DO di-eviction dan klien harus reconnect dengan `Last-Event-ID`.
- Heartbeat SSE `: ping` setiap 25 detik menjaga koneksi tetap hidup melewati proxy idle-timeout.
