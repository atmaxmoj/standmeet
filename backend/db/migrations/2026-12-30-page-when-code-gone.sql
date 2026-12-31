-- 2026-12-30-page-when-code-gone.sql — a page does not become public when its code goes.
--
-- The default of "open without an access code" was "open iff no ACTIVE code is bound". Withdrawing
-- an application revokes its code, so its cover page turned public: twelve cover letters were served
-- to anyone (owner report 2026-12-30).
--
-- 1. The default is now "open iff no code was ever bound" (any status). A page whose code was
--    revoked stays closed. No row is written: the owner's explicit choice is still the only thing a
--    microsite_access row records, and it still wins.
-- 2. access_codes.page_on_code_gone — the choice made when a code is bound to a page: what happens
--    to the page when its last code is revoked. 'trash' (default) = the page goes to the trash;
--    'keep' = the page stays, closed. Existing rows get the default; it acts on later revokes only.
--
-- Re-runnable; a no-op on a fresh install (schema.sql has it).
-- events: none (owner configuration)
ALTER TABLE access_codes ADD COLUMN IF NOT EXISTS page_on_code_gone text NOT NULL DEFAULT 'trash';
ALTER TABLE access_codes DROP CONSTRAINT IF EXISTS access_codes_page_on_code_gone_check;
ALTER TABLE access_codes ADD CONSTRAINT access_codes_page_on_code_gone_check
    CHECK (page_on_code_gone IN ('trash', 'keep'));

CREATE OR REPLACE FUNCTION microsite_opens_without_code(page uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(
        (SELECT ma.open_without_code FROM microsite_access ma WHERE ma.page_id = page),
        NOT EXISTS (SELECT 1 FROM access_codes ac WHERE ac.microsite_id = page)
    )
$$;
