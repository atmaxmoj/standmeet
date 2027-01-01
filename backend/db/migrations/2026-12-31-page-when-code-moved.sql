-- 2026-12-31-page-when-code-moved.sql — a page does not become public when its code is moved away.
--
-- The default of "open without an access code" is "open iff no code was ever bound", and "ever" was
-- read from the codes that point at the page NOW. Binding a page's only code to another page (or
-- clearing the binding) left no code pointing at it, so the page read as "never bound" and was
-- served to anyone (live instance, 2026-12-31).
--
-- A code that leaves a page now records the page as closed, in the one place the rule reads
-- (microsite_access). It is a trigger on the column, so every writer of the binding is covered.
-- An existing row is the owner's choice and is not touched; the owner can still open the page.
-- A page whose code left before this upgrade cannot be known from the data and is not changed.
--
-- Re-runnable; a no-op on a fresh install (schema.sql has it).
-- events: none (owner configuration)
CREATE OR REPLACE FUNCTION microsite_closed_when_code_leaves() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO microsite_access (page_id, owner_id, open_without_code)
    SELECT m.id, m.owner_id, false FROM microsites m WHERE m.id = OLD.microsite_id
    ON CONFLICT (page_id) DO NOTHING;
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS access_codes_page_left_upd ON access_codes;
CREATE TRIGGER access_codes_page_left_upd AFTER UPDATE OF microsite_id ON access_codes
    FOR EACH ROW WHEN (OLD.microsite_id IS NOT NULL AND OLD.microsite_id IS DISTINCT FROM NEW.microsite_id)
    EXECUTE FUNCTION microsite_closed_when_code_leaves();
DROP TRIGGER IF EXISTS access_codes_page_left_del ON access_codes;
CREATE TRIGGER access_codes_page_left_del AFTER DELETE ON access_codes
    FOR EACH ROW WHEN (OLD.microsite_id IS NOT NULL)
    EXECUTE FUNCTION microsite_closed_when_code_leaves();
