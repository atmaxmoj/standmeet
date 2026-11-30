# Self-host with nothing: Vercel / Cloudflare

**Status: DESIGN (2026-11-26). Nothing here is built.** Replaces the cloud plan in
`cloud-multitenant.md` (shelved the same day).

## The decision

The owner decided on 2026-11-26:

- StandMeet stays self-hosted: one owner per deployment.
- The installer starts with nothing: no terminal, no server, no domain.
- The installer will probably deploy to Vercel or to Cloudflare Workers.

Today's install needs a Linux server, Docker, a domain, DNS, ports 80/443, a terminal, and RAM for
11 containers (`infra/scripts/install.sh`, `infra/deploy/docker-compose.yml`). None of that exists on
Vercel or Workers. A serverless platform runs short request handlers. It keeps no process, no local
disk and no long-lived connection between requests.

## What breaks, piece by piece

Most of this list matches the statelessness items of the shelved cloud inventory. The multi-tenant
items fall away: one deployment still has one owner.

| Piece today | Why it does not fit serverless | Proposed replacement |
|---|---|---|
| Next.js app | fits | Vercel runs it natively. Workers runs it through OpenNext. |
| Go backend, one long-running server | no long-running process; boot does heavy work (role seeding, block restore, search reindex: `boot_wireup.go:310`) | The whole router runs as one function per request. Boot work moves to a one-off step at deploy time, or runs lazily on first use. In-memory registries (`blockwire/installed_mount.go:36`) load from Postgres per request, with a short cache. |
| Postgres 16 + pgvector (own image) | no own database container | A hosted Postgres with pgvector: Supabase or Neon, provisioned by the platform's marketplace on the deploy click. `schema.sql` stays the single source. |
| Meilisearch | no stateful service; and Postgres `to_tsvector('english')` cannot split Chinese (`docs/deploy.md`) | A Chinese-capable Postgres extension: PGroonga on Supabase, or `lakebase_tokenizer` on Neon. Measure before choosing. Meilisearch goes. |
| Redis (sessions, 1-day job pool, rate limits) | one more account and service | Move to Postgres tables (unlogged where loss is fine). One fewer account. Fall back to Upstash only if measurement shows Postgres cannot carry the rate limits. |
| River workers (jobs, periodic work) | no always-on worker | A scheduled call drains the queue for a bounded time. Vercel Hobby crons run only once a day (verify), so the tick comes from the database itself (`pg_cron` + `pg_net` on Supabase) or from Vercel Queues. |
| silo / MinIO | no own storage container | The database vendor's S3-compatible storage (Supabase Storage), or Cloudflare R2. The backend already speaks S3 (`aws-sdk-go-v2`). |
| bwrap sandboxes with `SYS_ADMIN` | no namespaces or capabilities on either platform | Built-in capabilities (retrieval, asking the visitor, summarising, booking, mail) are first-party code: run them in the function process, no sandbox. Third-party code (installed blocks, stdio MCP servers) runs in Vercel Sandbox (Firecracker, GA 2026-01) or Cloudflare Sandbox (GA 2026-04), or is not offered on serverless. |
| builder (microsite builds) | no build worker | Build in the owner's browser with esbuild-wasm on the admin page, upload the static output to storage. No server builds anything. |
| Gotenberg (résumé PDF) | no Chromium container | A Chromium function (`@sparticuz/chromium`) on Vercel, or Cloudflare Browser Rendering. |
| im-bridge (Telegram long-poll, Discord gateway) | no long-lived connection | Telegram over webhooks. Discord over the HTTP interactions endpoint: slash commands work; plain DMs to the bot need the gateway and are lost. |
| updater (redeploys its own stack) | the platform owns deploys | Upgrade = sync the owner's GitHub fork; the platform redeploys. Migrations run in the build step. The admin shows "a new version is out → update" and links to the sync. |
| Speech-to-text in the backend (~240 MB model) | too big for a function; CPU-heavy | In the visitor's browser (decided 2026-11-25, see `cloud-multitenant.md` "Voice input"). |
| MCP (stateful sessions) | requests may hit different instances | Stateless streamable-HTTP mode. |
| SSE chat stream | fits within limits | Vercel functions stream; default max 300 s on every plan (Pro up to 800 s). An agent turn fits. |
| Caddy, domain, certificates | the platform does this | The installer gets `<project>.vercel.app` or `<name>.workers.dev` at once. A custom domain is added in the platform's dashboard later. |

## Both must be one click (owner, 2026-11-26)

One click means: the installer presses one button and opens no other account by hand. What each
button can create on its own (checked 2026-11-26):

- **Vercel:** the deploy button's `stores` parameter creates a Marketplace database during the
  clone (Neon, Supabase, Turso). Postgres works in one click.
- **Cloudflare:** the deploy button creates KV, D1 and R2 by itself (automatic provisioning, open
  beta). Hyperdrive needs a Postgres that already exists elsewhere, so Postgres is not one click on
  Cloudflare. Workers run JavaScript/TypeScript (or WebAssembly), not a Go server. Containers can run
  our Go image, but they need the paid plan, their disk does not persist, and the button's support for
  them is unconfirmed. The button needs a public repo and does not fully support monorepos.

So one click on Cloudflare forces two things:

1. **The data lives in D1 (SQLite)**, files in R2, vectors in Vectorize, jobs in Queues.
2. **The backend runs as a Worker**, so it is TypeScript.

The backend today is about 178,000 lines of Go (tests excluded), 3,300 lines of SQL queries and a
2,200-line Postgres schema with about 75 Postgres-only lines (pgvector, jsonb, citext, arrays).

Options:

| | A. TypeScript + SQLite everywhere | B. Keep Go + Postgres |
|---|---|---|
| Vercel | one click (Turso through `stores`) | one click (Neon through `stores`), if Vercel's Go runtime carries the router |
| Cloudflare | one click (D1, R2, Vectorize, Queues) | not one click: the installer also opens a Postgres account and pastes its URL |
| Docker | Node + an SQLite file | as today |
| Code | the backend is rewritten in TypeScript; one runtime with the app and the SDK | statelessness work only |
| Search | SQLite FTS5 everywhere; Chinese split in the app before indexing | Postgres + a Chinese tokenizer |

A is the only option where both buttons are one click. It is a rewrite of the backend.

## Vercel or Cloudflare first (written before the one-click rule)

| | Vercel + Supabase | Cloudflare Workers + Containers |
|---|---|---|
| Cost for one owner | $0 on free tiers (Vercel Hobby, Supabase free) | $5/month Workers Paid, plus container usage |
| Go backend | rewrite as a stateless function (Go runtime: verify support and limits) | the Docker image can run as a Container nearly as is; still needs external Postgres (Hyperdrive) |
| Accounts the installer opens | Vercel + Supabase (Supabase links through the Vercel marketplace) | Cloudflare + a Postgres vendor |
| Code change | large: statelessness everywhere | smaller at first; containers sleep, so the boot work and in-memory state still have to go |

Recommendation: **Vercel + Supabase first.** The installer starts with nothing, so $0 and one deploy
button matter most. Supabase gives Postgres, pgvector, a Chinese tokenizer (PGroonga), storage and a
scheduler in one account. Cloudflare follows once the code is stateless; at that point it is mostly
a second deploy target.

The Docker install stays, running the same stateless code against local Postgres and storage. It
serves people who already have a server.

## The install, end to end

1. The installer clicks "Deploy to Vercel" on the StandMeet site.
2. Vercel forks the repo into their GitHub, asks them to add Supabase, and fills the env values itself.
3. The build runs the schema migration. The installer gets `https://<project>.vercel.app`.
4. The page shows the claim screen. No one-time link is needed: the first visitor to finish sign-up
   on an unclaimed instance becomes the owner, and the claim screen says so plainly. (Decide: is a
   race on a fresh public URL acceptable, or must the claim be bound to the Vercel account?)
5. The setup wizard: name and handle → AI key → connect Claude (copy one MCP line) → done.
6. Later, in the admin: custom domain (with a DNS check), mail and calendar.

## UI work this adds to the overhaul

- The claim screen without a terminal link, and the setup wizard above.
- "A new version is out" in the admin, linking to the fork sync.
- Settings drop what the platform now owns: upgrade button, background work, internal hosts,
  container health.
- Features that serverless cannot run (third-party stdio MCP, Discord DMs) say so where they appear,
  with the reason.

## Measure or verify before building

- Vercel's Go runtime: support status, cold start of the whole router, bundle size limit.
- Supabase: PGroonga on the owner's bilingual corpus versus Meilisearch, answer quality and latency.
- Postgres in place of Redis for sessions and rate limits: write load per chat turn.
- Vercel Hobby limits: cron frequency, function duration, and the terms for personal use.
- Résumé PDF in a Chromium function: cold start and size.

## Order

1. Make the backend stateless: no boot work, no in-memory registries, built-in capabilities in process.
2. Replace Redis and Meilisearch with Postgres; storage through S3 only.
3. Queue drain on a schedule; im-bridge on webhooks; voice in the browser; microsite builds in the browser.
4. Vercel deploy button + Supabase integration; the claim and setup screens.
5. Cloudflare as a second target.
