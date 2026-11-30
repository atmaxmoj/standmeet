# Cloud mode: many owners on one deployment

**Status: SHELVED (2026-11-26).** The owner chose self-host on Vercel / Cloudflare instead: see
`serverless-selfhost.md`. The middleware review and "Voice input" below still feed that plan.

## The decision

The owner decided this on 2026-11-25:

1. Many owners share one deployment. The number of machines does not depend on the number of owners. No owner gets a process, a container or a connection of its own.
2. A visitor's chat runs on the owner's own API key (BYO key). The platform pays for no inference.
3. Self-host stays. It is the same code and the same images. Self-host is a cloud with one owner and sign-up closed.

Rejected: one hosted container per owner. It is simple, but cost and boot time grow with owners.

## Rule for every middleware choice

Each middleware must pass two tests:

- **One box:** it runs inside the self-host compose file on one machine.
- **Many boxes:** in cloud, the same protocol can point at a managed service, and adding owners never adds an instance of it.

A choice that only passes one test is replaced, or it gets a second driver behind the same interface.

## What the code assumes today

The tables are ready: nearly every domain table carries `owner_id` (`backend/db/schema.sql:44`).
The single-owner assumption is in code:

- About 40 call sites resolve a visitor's owner as "the first owner" (`FirstHandle`, `LoadSoleOwner`, `GetFirstOwnerHandle` in `db/queries/owner/owners.sql:18`). No route reads the Host header.
- `instance_settings` is one row (`schema.sql:188`). It mixes platform facts (`internal_hosts`, captcha, domain allowlist) with owner facts.
- The claim flow claims the whole instance once (`owner/usecase/claim.go:49`).
- Boot does per-owner work for the sole owner: role seeding, block restore, search reindex (`wire/builtin_roles.go:26`, `boot_wireup.go:310`, `wire/periodic.go:77`).
- Process memory holds one owner's state: the block registry (`blockwire/installed_mount.go:36`), the favicon cache (`cmd/server/boot_favicon.go:48`).

Owner sessions, owner MCP keys and providers are already per owner. Access codes are globally unique, so a visitor with a code already resolves to the right owner.

## URL scheme: one origin per owner

Each owner gets `<handle>.<platform domain>`. A custom domain maps to the same owner. The admin lives on its own origin.

Why not `/<handle>/…` paths: owners write microsites with their own JavaScript. On one shared origin, one owner's page can read another owner's visitor tokens in `localStorage` and cookies. Separate origins make the browser enforce the boundary. Microsite `<base href>` and SEO (robots, sitemap, favicon) also stay as they are today, one site per origin.

The resolver is one middleware: Host → owner. It runs before every public route and passes the owner down. The 40 "first owner" call sites take that owner as a parameter. Self-host has one owner, so the resolver returns that owner for every host. No setting chooses the mode.

## Middleware, one by one

| Piece | Today | Cloud verdict | Change |
|---|---|---|---|
| Postgres 16 + pgvector | `standmeet-db` image | **Keep.** Managed Postgres in cloud. | Turn on row-level security keyed on `owner_id` as the second wall: a missed `WHERE owner_id` in one query must not leak another owner's notes. Put a connection pooler (PgBouncer, transaction mode) in front, since replicas × pool size grows. |
| River (jobs on Postgres) | `wire/periodic.go:48` | **Keep.** Shared queues scale with jobs, not owners. | Periodic jobs that loop over "the owner" loop over owners in batches, or run on demand. |
| Block storage | one Postgres schema per owner × block (`plugin/blockstore/store.go:72`) | **Replace.** Thousands of owners × blocks = catalog bloat and slow migrations. | Shared tables with an `owner_id` column, under the same row-level security. |
| Redis 7 | sessions, 1-day job pool, rate limits | **Keep.** Managed Redis in cloud. | Every key carries the owner. Rate limits key on owner + IP, so one owner's crowd does not spend another owner's budget (`infra/middleware/ratelimit.go:72`). |
| Meilisearch 1.10 | corpus search, filtered by owner (`corpus/search/search.go:82`) | **Doubtful.** The open-source build is one node with no sharding. All owners share one index, and a full reindex runs per owner at boot. | Measure Postgres full-text search plus the pgvector already in the db image on the real corpus. If quality holds, remove Meilisearch: one fewer stateful service, and search inherits row-level security. If not, use Meilisearch tenant tokens and on-demand per-owner reindex. |
| MinIO-compatible store (silo) | assets | **Keep the protocol.** Self-host keeps silo; cloud points the same S3 client at S3 or R2. | Microsite builds move from the shared `/srv/microsites` volume into the object store, so any replica can serve them. |
| Gotenberg | résumé PDFs | **Keep.** Stateless, scales out. | Put renders on the River queue so a burst does not stall requests. |
| Caddy, on-demand TLS | one domain allowlist in `instance_settings` | **Keep.** On-demand TLS is how hosted platforms issue certificates for many custom domains. | A wildcard certificate for `*.<platform domain>` (DNS challenge). Caddy's `ask` endpoint reads a new `owner_domains(domain unique, owner_id)` table. |
| Sandboxes | `docker.sock` + bubblewrap with `SYS_ADMIN`; workspaces on local disk | **Replace in cloud.** It trusts one owner. Many owners means hostile neighbours running code: blocks, microsite builds, stdio MCP servers. | Cloud: a gVisor or Firecracker runner pool behind the existing sandbox interface, workspaces in the object store. Self-host keeps bubblewrap. This is the largest piece. |
| Builder | queue-based worker | **Keep.** | Runs inside the cloud sandbox; writes output to the object store. |
| IM bridge | one Telegram long-poll and one Discord gateway connection per owner token (`im-bridge/src/main.ts`) | **Replace in cloud.** Connections grow with owners. | Cloud: one platform bot per IM. Telegram over webhooks; Discord over the HTTP interactions endpoint. An owner links by the pairing code that already exists (`im_links.pairing_code`). Self-host keeps the owner's own bot. |
| Updater | the owner redeploys the stack | **Self-host only.** | Cloud deploys through CI. The upgrade op becomes operator-only. |
| In-process speech-to-text (sherpa-onnx) | `infra/stt/engine.go`; the only caller is the visitor composer's mic (`routes/public/transcribe.go`) | **Move to the client.** One owner's audio pins a CPU every other owner shares, and the ~240 MB model sits in every backend replica. | See "Voice input" below. |
| MCP transport | mcp-go streamable server, stateful sessions | **Change mode.** | Stateless mode, or session state in Redis, so any replica answers. |
| Secrets | one `INSTANCE_SECRET` seals every stored key | **Change.** With BYO keys, one leaked secret exposes every owner's API key. | Envelope encryption: a data key per owner, wrapped by a KMS key in cloud and by `INSTANCE_SECRET` in self-host. |
| In-memory caches | block registry, favicon, live settings | **Change.** | Load per owner on demand. Invalidate across replicas through Redis pub/sub. |

## Voice input

Today the visitor's browser records, converts to 16 kHz WAV (`sdk/.../use-voice-input.ts`), and posts it. SenseVoice-Small runs inside the backend process (`docs/design/voice-input.md`).

The 2026-09-30 survey rejected a model inside the page: browser Whisper was weak on Chinese (whisper-tiny zh CER ≈ 71%), had no mixed-language speech, and cost a visitor 75–200 MB. SenseVoice in WASM is ~240 MB. That finding still holds, so "the client" here means the platform's own recognizer in the browser and the device, not a model the page downloads.

Proposed chain, first match wins:

1. **Browser speech recognition, on the device only.** The page sets `processLocally = true` and first calls `SpeechRecognition.available({langs: [<html lang>], processLocally: true})`. It uses the browser only when the answer is `available`. With `processLocally` the audio does not leave the device. It never calls `install()`: a language pack is about 60 MB, and a visitor asking one question should not download it. Never use the default mode: it sends the audio to Google's servers. Checked 2026-11-25: Chrome shipped this in 139 (Google-branded Chrome; not ChromeOS); Edge has it as experimental; Firefox is prototyping; Safari is unverified. One language per session, so mixed Chinese–English speech is not handled. Few visitors will have the pack installed, so this step is a bonus, not the main path.
2. **The same SenseVoice model, in the page.** sherpa-onnx has a WebAssembly build. The page downloads the int8 model (about 230 MB unpacked, about 170 MB compressed) on the first press of the mic, shows the size and a progress bar before it starts, and the browser caches it. Subdomains of the platform domain share the browser's cache partition; a custom domain downloads it once more. Devices that report little memory (`navigator.deviceMemory` below 4) do not get the mic.

The owner decided on 2026-11-25 that voice is local: no server, no owner key. The server engine (`internal/infra/stt`, `/api/v1/transcribe`) and the ~270 MB it adds to the backend image are removed, in cloud and in self-host alike.

The SDK hook keeps one shape (`toggle`, `state`, `onText`); only the engine behind it changes. Owner-side apps (desktop cue, phone) already capture on the device and do not use this endpoint.

Neither step sends audio off the device, so both keep the 2026-10-01 rule "speech processing is our own infra". Step 2 is the main path.

## Settings split

`instance_settings` splits into two:

- **Platform** (operator only): sign-up open or closed, internal hosts, captcha, upgrade, background work, events.
- **Owner** (each owner): handle, custom domains, the AI provider and key, mail and calendar, IP bans, monitoring.

IP bans become per owner. Today one owner's ban blocks the IP for everyone (`db/queries/security/banned_ips.sql:36`).

## Boot

Boot does no per-owner work. Role and skill seeding runs once at sign-up (`claim.go:76` already does it for the claim). Block restore and search reindex run lazily on an owner's first request after a deploy.

## What this changes in the UI

These screens join the UI/UX overhaul:

1. **Sign up** replaces "claim this instance". Self-host shows the claim screen until the first owner exists, then closes sign-up.
2. **First run** asks for the AI key in step one, because nothing answers a visitor without it. It says plainly that the key is the owner's and the platform stores it sealed.
3. **Your address:** pick a handle, see `<handle>.<platform domain>`, add a custom domain with the DNS record to set.
4. **Settings** loses what moves to the operator: upgrade, background work, events, internal hosts.
5. **IM:** cloud shows "link the StandMeet bot" with a pairing code. Self-host keeps "paste your bot token".
6. **Operator console** (new, separate origin): owners, sign-up switch, queues, sandbox pool, usage per owner.
7. **Export and leave:** download everything as a vault, to move to self-host.

## Decisions for the owner

None open.


Settled 2026-11-25:

- The platform domain is a deploy value the cloud operator sets once. The design does not depend on it. Self-host does not use it: one owner answers every host.
- Meilisearch goes if the measurement below says Postgres search is good enough. The owner approved this in advance.

## Open items to measure before building

- Postgres search versus Meilisearch on the owner's real corpus: answer quality and p95 latency.
- SenseVoice in the page: first-load time and peak memory on a mid-range phone, and whether a smaller Chinese–English model holds the same quality.
- Row-level security overhead on the hottest queries (visitor retrieval).
- Sandbox runner: gVisor versus Firecracker cold start against the "one turn" lifetime (`docs/design` sandbox-lives-one-turn).

## Order

1. Host → owner resolver and the 40 call sites. Nothing else works without it.
2. Settings split, sign-up, boot without per-owner work.
3. Row-level security, per-owner secrets, Redis keys, per-owner caches.
4. Object store for microsite builds; search decision.
5. Cloud sandbox runner; platform IM bots.
