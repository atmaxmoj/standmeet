-- 2026-12-25-microsite-rebuild.sql — an upgraded instance rebuilds its own live microsites.
--
-- A microsite bundles the SDK it was built with, so a chat fix reached a live page only after someone
-- rebuilt that page (194 of them by hand for v0.1.227). Now each build records the release that built
-- it, and the "microsite rebuild" job builds a live page of another release again from the same source.
--
-- builder_version — the release that built the row, stamped at claim. '' for every row here: their
-- release is unknown, so each live page is rebuilt once after this upgrade.
-- rebuild_of — the live build a row builds again; NULL = the owner's own build.
--
-- Re-runnable; a no-op on a fresh install (schema.sql has it).
ALTER TABLE microsite_builds ADD COLUMN IF NOT EXISTS builder_version text NOT NULL DEFAULT '';
ALTER TABLE microsite_builds ADD COLUMN IF NOT EXISTS rebuild_of uuid
    REFERENCES microsite_builds(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS microsite_builds_rebuild_of_idx
    ON microsite_builds (rebuild_of) WHERE rebuild_of IS NOT NULL;
