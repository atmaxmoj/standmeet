-- 2026-12-25-microsite-shell.sql — a microsite follows the SDK of the site it lives on.
--
-- A page used to bundle the SDK, so every release rebuilt every live page (builder_version ≠ release).
-- Now the page imports the SDK from the site (/sdk/) when it opens, and what a build still carries of
-- ours is only its shell: the builder's template (entry, theme, traffic script). A live page is rebuilt
-- when that changes, not once per release.
--
-- shell — a hash of the template, stamped at claim. '' for every row here: each live page is rebuilt
-- once more after this upgrade, and that build is the one that follows the site.
--
-- Re-runnable; a no-op on a fresh install (schema.sql has it).
ALTER TABLE microsite_builds ADD COLUMN IF NOT EXISTS shell text NOT NULL DEFAULT '';
ALTER TABLE microsite_builds DROP COLUMN IF EXISTS builder_version;
