-- 2027-01-01-provider-fallback.sql — when a provider stops answering, the page keeps answering.
--
-- The Anthropic account of the live instance ran out of credit (2026-12-31) and every visitor turn
-- failed until the owner moved the instance to another provider by hand.
--
--   owners.fallback_policy   the owner's rules (docs/design/provider-fallback.md): provider order,
--                            an ordered rule list, and the default rule. '{}' = the factory default:
--                            the next provider in the book that is not failing, cautiously.
--   conversations.degraded   '' | 'fallback' (a turn ran on another provider than meant) | 'held'
--                            (a turn was held: the visitor was told the owner cannot answer now).
--   sent_notices             one row per owner notice that went out, by event: a job that runs
--                            twice for one event sends once.
--
-- Re-runnable; a no-op on a fresh install (schema.sql has it).
-- events: none (owner configuration, a conversation mark, a delivery ledger)
ALTER TABLE owners ADD COLUMN IF NOT EXISTS fallback_policy jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS degraded text NOT NULL DEFAULT '';
ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conversations_degraded_check;
ALTER TABLE conversations ADD CONSTRAINT conversations_degraded_check
    CHECK (degraded IN ('', 'fallback', 'held'));
CREATE TABLE IF NOT EXISTS sent_notices (
    event_id text        PRIMARY KEY,
    owner_id uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    sent_at  timestamptz NOT NULL DEFAULT now()
);
