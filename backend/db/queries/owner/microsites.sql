-- name: CreateMicrosite :one
INSERT INTO microsites (owner_id, slug, title)
VALUES ($1, $2, $3)
RETURNING id, owner_id, slug, title, status,
          live_build_id, staging_build_id, previous_live_build_id,
          allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at;

-- name: GetMicrositeBySlug :one
SELECT id, owner_id, slug, title, status,
       live_build_id, staging_build_id, previous_live_build_id,
       allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at
FROM microsites
WHERE owner_id = $1 AND slug = $2 AND status != 'deleted';

-- name: GetMicrositeBySlugAny :one
-- Like GetMicrositeBySlug but INCLUDING a soft-deleted row — the home singleton's get-or-restore
-- needs to see a 'deleted' home to un-delete it. Safe as :one because the reserved home slug is
-- unique per owner across all statuses (microsites_one_home_per_owner).
SELECT id, owner_id, slug, title, status,
       live_build_id, staging_build_id, previous_live_build_id,
       allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at
FROM microsites
WHERE owner_id = $1 AND slug = $2;

-- name: RestoreMicrosite :one
-- Un-delete a soft-deleted row (status → 'active'). Used only for the home singleton, whose
-- one-per-owner index guarantees this targets exactly one row.
UPDATE microsites
SET status = 'active', updated_at = now()
WHERE owner_id = $1 AND slug = $2
RETURNING id, owner_id, slug, title, status,
          live_build_id, staging_build_id, previous_live_build_id,
          allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at;

-- name: GetMicrositeByID :one
SELECT id, owner_id, slug, title, status,
       live_build_id, staging_build_id, previous_live_build_id,
       allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at
FROM microsites
WHERE id = $1 AND status != 'deleted';

-- name: ListMicrositesByOwner :many
-- Includes allow_byoai, plus **which codes open this page** (the other end of the binding).
-- Code->page is at most one; page->code has no such limit, so this is an array, not a single value.
-- Empty array = no code points at it, it can only be opened anonymously.
SELECT cp.id, cp.owner_id, cp.slug, cp.title, cp.status,
       cp.live_build_id, cp.staging_build_id, cp.previous_live_build_id,
       cp.allow_byoai, cp.store_writable, cp.seo_title, cp.seo_description, cp.seo_image,
       cp.created_at, cp.updated_at, cp.bundle_id, cp.expired_at,
       COALESCE(
           ARRAY(
               SELECT ac.code::text FROM access_codes ac
               WHERE ac.microsite_id = cp.id AND ac.status = 'active'
               ORDER BY ac.created_at
           ),
           ARRAY[]::text[]
       )::text[] AS bound_codes,
       microsite_opens_without_code(cp.id)::boolean AS open_without_code
FROM microsites cp
WHERE cp.owner_id = $1 AND cp.status != 'deleted'
ORDER BY cp.created_at DESC;

-- name: ListMicrositesPage :many
-- One page of the admin list, newest first (docs/design/paging.md), with the same bound_codes.
-- slug: empty = every page, else only that one (the editor and the homepage block read one row).
-- scope: 'pages' = every page but the homepage (the reserved slug 'home' has its own block).
-- q: case-insensitive substring of the slug or the title. total: how many match, on every page.
SELECT cp.id, cp.owner_id, cp.slug, cp.title, cp.status,
       cp.live_build_id, cp.staging_build_id, cp.previous_live_build_id,
       cp.allow_byoai, cp.store_writable, cp.seo_title, cp.seo_description, cp.seo_image,
       cp.created_at, cp.updated_at, cp.bundle_id, cp.expired_at,
       COALESCE(
           ARRAY(
               SELECT ac.code::text FROM access_codes ac
               WHERE ac.microsite_id = cp.id AND ac.status = 'active'
               ORDER BY ac.created_at
           ),
           ARRAY[]::text[]
       )::text[] AS bound_codes,
       microsite_opens_without_code(cp.id)::boolean AS open_without_code,
       (SELECT COUNT(*) FROM microsites c2
        WHERE c2.owner_id = sqlc.arg('owner_id') AND c2.status != 'deleted'
          AND (sqlc.arg('slug')::text = '' OR c2.slug = sqlc.arg('slug'))
          AND (sqlc.arg('scope')::text <> 'pages' OR c2.slug <> 'home')
          AND (sqlc.arg('q')::text = '' OR c2.slug ILIKE '%' || sqlc.arg('q') || '%'
            OR c2.title ILIKE '%' || sqlc.arg('q') || '%'))::int AS total
FROM microsites cp
WHERE cp.owner_id = sqlc.arg('owner_id') AND cp.status != 'deleted'
  AND (sqlc.arg('slug')::text = '' OR cp.slug = sqlc.arg('slug'))
  AND (sqlc.arg('scope')::text <> 'pages' OR cp.slug <> 'home')
  AND (sqlc.arg('q')::text = '' OR cp.slug ILIKE '%' || sqlc.arg('q') || '%'
    OR cp.title ILIKE '%' || sqlc.arg('q') || '%')
  AND (sqlc.narg('after_at')::timestamptz IS NULL
    OR (cp.created_at, cp.id) < (sqlc.narg('after_at'), sqlc.narg('after_id')::uuid))
ORDER BY cp.created_at DESC, cp.id DESC
LIMIT sqlc.arg('lim');

-- name: RenameMicrosite :one
-- Change a microsite's slug (its /p/<slug> address). The owner+slug unique index rejects a
-- collision. Access codes reference the microsite by id, so their bindings follow the rename.
UPDATE microsites
SET slug = $3, updated_at = now()
WHERE owner_id = $1 AND slug = $2 AND status != 'deleted'
RETURNING id, owner_id, slug, title, status,
          live_build_id, staging_build_id, previous_live_build_id,
          allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at;

-- name: SetMicrositeByoai :one
-- Whether this page lets a reader use their own key **when no one presents a grant**. Void once a
-- code arrives (I-4).
UPDATE microsites
SET allow_byoai = $3, updated_at = now()
WHERE owner_id = $1 AND slug = $2 AND status != 'deleted'
RETURNING id, owner_id, slug, title, status,
          live_build_id, staging_build_id, previous_live_build_id,
          allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at;

-- name: SetMicrositeOpenWithoutCode :execrows
-- The owner's explicit "open without an access code" for one page (microsite_access). 0 rows =
-- no such live page.
INSERT INTO microsite_access (page_id, owner_id, open_without_code)
SELECT cp.id, cp.owner_id, sqlc.arg('open_without_code')::boolean
FROM microsites cp
WHERE cp.owner_id = sqlc.arg('owner_id') AND cp.slug = sqlc.arg('slug') AND cp.status != 'deleted'
ON CONFLICT (page_id) DO UPDATE
SET open_without_code = EXCLUDED.open_without_code, updated_at = now();

-- name: MicrositeOpensWithoutCode :one
SELECT microsite_opens_without_code(sqlc.arg('page_id'))::boolean AS open_without_code;

-- name: TrashMicrositeGoneWithCode :execrows
-- The page goes to the trash with its last code (access_codes.page_on_code_gone = 'trash'). Acts
-- only when all of these hold: the owner revoked the code (an expired bundle is retention's, and
-- comes back with a restore); no other active code is bound; the owner did not open the page to
-- everyone; the page is not the reserved home. 0 rows = nothing to do; a rerun is a no-op.
UPDATE microsites m
SET status = 'deleted', updated_at = now()
FROM access_codes ac
WHERE ac.id = sqlc.arg('code_id') AND ac.owner_id = sqlc.arg('owner_id')
  AND ac.status = 'revoked' AND ac.revoked_reason = '' AND ac.page_on_code_gone = 'trash'
  AND m.id = ac.microsite_id AND m.status != 'deleted' AND m.slug != 'home'
  AND NOT microsite_opens_without_code(m.id)
  AND NOT EXISTS (
      SELECT 1 FROM access_codes other
      WHERE other.microsite_id = m.id AND other.status = 'active');

-- name: CodeOpensMicrosite :one
-- Does this code (a visitor session's code) open this page: an active code bound to it.
SELECT EXISTS (
    SELECT 1 FROM access_codes ac
    WHERE ac.id = sqlc.arg('code_id') AND ac.microsite_id = sqlc.arg('page_id') AND ac.status = 'active'
)::boolean AS opens;

-- name: SetMicrositeLive :one
-- Move the current live_build_id into previous_live_build_id (to support rollback), then set the new live.
UPDATE microsites
SET previous_live_build_id = live_build_id,
    live_build_id          = $2,
    updated_at             = now()
WHERE id = $1
RETURNING id, owner_id, slug, title, status,
          live_build_id, staging_build_id, previous_live_build_id,
          allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at;

-- name: SetMicrositeStaging :one
UPDATE microsites
SET staging_build_id = $2, updated_at = now()
WHERE id = $1
RETURNING id, owner_id, slug, title, status,
          live_build_id, staging_build_id, previous_live_build_id,
          allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at;

-- name: RollbackMicrositeLive :one
-- Promote previous_live_build_id back to live, clearing previous. When previous was already NULL
-- -> live is set to NULL too (the page goes offline, the next visitor gets a 404).
UPDATE microsites
SET live_build_id          = previous_live_build_id,
    previous_live_build_id = NULL,
    updated_at             = now()
WHERE id = $1
RETURNING id, owner_id, slug, title, status,
          live_build_id, staging_build_id, previous_live_build_id,
          allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at;

-- name: ClearMicrositeLive :one
-- Unpublish completely: drop BOTH live and previous so the page serves nothing. Unlike rollback
-- (which restores the previous build), this makes the page genuinely empty — the homepage then
-- falls through to the built-in DefaultHome. The draft/build artifacts are kept for re-publishing.
UPDATE microsites
SET live_build_id          = NULL,
    previous_live_build_id = NULL,
    updated_at             = now()
WHERE id = $1
RETURNING id, owner_id, slug, title, status,
          live_build_id, staging_build_id, previous_live_build_id,
          allow_byoai, store_writable, seo_title, seo_description, seo_image, created_at, updated_at, bundle_id, expired_at;

-- name: SoftDeleteMicrosite :exec
-- Into the trash. updated_at is the deletion time from here on: no write reaches a deleted page
-- (every lookup filters status), so the trash and its purge read it as such.
UPDATE microsites
SET status = 'deleted', updated_at = now()
WHERE id = $1;

-- name: ListTrashedMicrosites :many
-- The trash, newest delete first. The homepage is never here: it cannot be deleted.
SELECT id, slug::text AS slug, title, updated_at AS deleted_at
FROM microsites
WHERE owner_id = $1 AND status = 'deleted'
ORDER BY updated_at DESC, id DESC;

-- name: GetTrashedMicrositeSlug :one
SELECT slug::text AS slug FROM microsites WHERE id = $1 AND owner_id = $2 AND status = 'deleted';

-- name: RestoreTrashedMicrosite :execrows
-- A unique violation here means a live page took the slug since (microsites_owner_slug_idx).
UPDATE microsites SET status = 'active', updated_at = now()
WHERE id = $1 AND owner_id = $2 AND status = 'deleted';

-- name: ExpiredTrashedMicrosites :many
SELECT id FROM microsites WHERE status = 'deleted' AND updated_at < sqlc.arg('before')::timestamptz;

-- name: PurgeTrashedMicrosite :execrows
-- Builds cascade (microsite_builds.page_id ON DELETE CASCADE); their files are the caller's.
DELETE FROM microsites WHERE id = $1 AND status = 'deleted';

-- name: CreateMicrositeBuild :one
INSERT INTO microsite_builds (page_id, source_files)
VALUES ($1, $2)
RETURNING id, page_id, status, source_files, output_path,
          error_message, created_at, built_at, claimed_at, shell, rebuild_of;

-- name: ClaimBuild :one
-- One statement, so the pick and the lease are atomic: two builders can never take the same row.
-- Claimable = pending, or `building` whose lease ran out (its builder is gone). $1 is the lease
-- length in seconds. The owner's own builds go first: a new shell queues every live page for a
-- rebuild, and the owner must not wait behind them.
UPDATE microsite_builds
SET status = 'building', claimed_at = now(), shell = sqlc.arg(shell)
WHERE id = (
    SELECT id FROM microsite_builds
    WHERE status = 'pending'
       OR (status = 'building'
           AND (claimed_at IS NULL OR claimed_at < now() - make_interval(secs => sqlc.arg(lease_secs)::float8)))
    ORDER BY (rebuild_of IS NOT NULL), created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
RETURNING id, page_id, status, source_files, output_path,
          error_message, created_at, built_at, claimed_at, shell, rebuild_of;

-- name: RenewBuildLease :execrows
-- The builder is still working on this build. 0 rows = it is no longer `building` (settled, or
-- the row is gone).
UPDATE microsite_builds
SET claimed_at = now()
WHERE id = $1 AND status = 'building';

-- name: GetMicrositeBuild :one
SELECT id, page_id, status, source_files, output_path,
       error_message, created_at, built_at, claimed_at, shell, rebuild_of
FROM microsite_builds
WHERE id = $1;

-- name: GetLatestMicrositeBuild :one
SELECT id, page_id, status, source_files, output_path,
       error_message, created_at, built_at, claimed_at, shell, rebuild_of
FROM microsite_builds
WHERE page_id = $1
ORDER BY created_at DESC
LIMIT 1;

-- name: SetMicrositeBuildBuilt :one
UPDATE microsite_builds
SET status      = 'built',
    output_path = $2,
    built_at    = now()
WHERE id = $1
RETURNING id, page_id, status, source_files, output_path,
          error_message, created_at, built_at, claimed_at, shell, rebuild_of;

-- name: SetMicrositeBuildFailed :one
UPDATE microsite_builds
SET status        = 'failed',
    error_message = $2,
    built_at      = now()
WHERE id = $1
RETURNING id, page_id, status, source_files, output_path,
          error_message, created_at, built_at, claimed_at, shell, rebuild_of;

-- name: GetLatestBuiltMicrositeBuild :one
-- The one the preview should show: this page's **most recent successful build**.
--
-- Not GetLatestMicrositeBuild: that one doesn't filter status, so pending / building / failed could
-- come back, and those have no output -- the owner would see a blank and think the page they wrote
-- is broken.
-- Nor staging_build_id: that requires the agent to remember an extra promote_to_staging call, and
-- forgetting it shows nothing -- but the owner wants to "see what it just did".
SELECT id, page_id, status, source_files, output_path,
       error_message, created_at, built_at, claimed_at, shell, rebuild_of
FROM microsite_builds
WHERE page_id = $1 AND status = 'built'
ORDER BY created_at DESC
LIMIT 1;

-- name: QueueMicrositeRebuilds :execrows
-- One rebuild of every live build that carries another shell, from that build's own source. Not again
-- while one is waiting, nor after this shell was already tried (a page it breaks fails once per
-- shell, not once per run).
-- created_at is the live build's, one tick later: "the latest build" is where the owner's next edit
-- starts, so a draft written after the live build must stay the latest.
INSERT INTO microsite_builds (page_id, source_files, created_at, rebuild_of)
SELECT b.page_id, b.source_files, b.created_at + interval '1 microsecond', b.id
FROM microsites m JOIN microsite_builds b ON b.id = m.live_build_id
WHERE m.status != 'deleted' AND b.shell != sqlc.arg(shell)
  AND NOT EXISTS (
      SELECT 1 FROM microsite_builds r
      WHERE r.rebuild_of = b.id
        AND (r.status IN ('pending', 'building') OR r.shell = sqlc.arg(shell)));

-- name: ServeMicrositeRebuild :exec
-- A finished rebuild takes the place of the build it repeats, only if that one is still live (the
-- owner may have published or rolled back meanwhile). previous_live_build_id stays: rolling back
-- goes to the owner's previous version, not to the same page in the old shell. No row changes for the
-- owner's own build.
UPDATE microsites m
SET live_build_id = r.id
FROM microsite_builds r
WHERE r.id = $1 AND m.id = r.page_id AND m.live_build_id = r.rebuild_of;

-- name: DeleteReplacedMicrositeBuilds :many
-- Builds that a finished rebuild repeats and no page points at. The rebuild holds the same source.
-- `before` leaves time for a reader who still has the old page open to load the rest of its files.
DELETE FROM microsite_builds b
WHERE EXISTS (
        SELECT 1 FROM microsite_builds r
        WHERE r.rebuild_of = b.id AND r.status = 'built'
          AND r.built_at < sqlc.arg(before)::timestamptz)
  AND NOT EXISTS (
        SELECT 1 FROM microsites m
        WHERE b.id IN (m.live_build_id, m.staging_build_id, m.previous_live_build_id))
RETURNING b.id, b.page_id;

-- name: SetMicrositeSEO :exec
-- Per-page SEO: the title + description injected into the served page's <head>. Owner-scoped by
-- (owner_id, slug). Empty strings clear a field (the built page then keeps its own <title>).
UPDATE microsites SET seo_title = $3, seo_description = $4, seo_image = $5, updated_at = now()
WHERE owner_id = $1 AND slug = $2 AND status != 'deleted';

-- name: SetMicrositeStoreWritable :exec
-- Owner toggles whether this page's store accepts visitor writes. Owner-scoped by (owner_id, slug).
UPDATE microsites SET store_writable = $3, updated_at = now()
WHERE owner_id = $1 AND slug = $2 AND status != 'deleted';

-- name: GetMicrositeStorePolicy :one
-- The page's store policy; no row → the caller uses the defaults.
SELECT max_docs, review FROM microsite_store_policy WHERE page_id = $1;

-- name: UpsertMicrositeStorePolicy :exec
-- Set the page's store policy (both fields; the caller fills an unchanged one from the current row).
INSERT INTO microsite_store_policy (page_id, max_docs, review, updated_at)
VALUES ($1, $2, $3, now())
ON CONFLICT (page_id) DO UPDATE SET max_docs = excluded.max_docs, review = excluded.review,
    updated_at = now();
