-- 2027-01-01-provider-alert-mailed.sql — one provider alert event is mailed once.
--
-- The mail for provider.failing / provider.recovered is a job, and a job can run twice for one
-- event (a crash after the send, a redelivery). owner_providers.health_mailed_event keeps the id
-- of the last event whose mail went out, so a second run of the same event sends nothing.
--
-- Re-runnable; a no-op on a fresh install (schema.sql has it).
-- events: none (a delivery mark)
ALTER TABLE owner_providers ADD COLUMN IF NOT EXISTS health_mailed_event text NOT NULL DEFAULT '';
