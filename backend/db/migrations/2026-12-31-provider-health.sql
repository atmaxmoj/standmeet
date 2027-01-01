-- 2026-12-31-provider-health.sql — the owner is told when an inference provider stops working.
--
-- A provider's account ran out of credit on the live instance (2026-12-31): every visitor turn
-- failed and nobody was told. Each provider row now carries what is known about it:
--
--   health_state       '' (never checked) | 'ok' | 'failing' (it refused for credit or for the key)
--   health_detail      the provider's own answer at the last check that had one
--   health_checked_at  when a real turn or a probe last settled the state
--   health_probed_at   when the daily probe last took this row. The probe claims a row by moving
--                      this mark, so one provider is asked at most once a day however often the
--                      job runs.
--
-- owners.provider_alerts_enabled — the owner's switch: off = no probe request and no mail.
--
-- Re-runnable; a no-op on a fresh install (schema.sql has it).
-- events: none (columns; the facts are recorded in Go as provider.failing / provider.recovered)
ALTER TABLE owner_providers ADD COLUMN IF NOT EXISTS health_state text NOT NULL DEFAULT '';
ALTER TABLE owner_providers ADD COLUMN IF NOT EXISTS health_detail text NOT NULL DEFAULT '';
ALTER TABLE owner_providers ADD COLUMN IF NOT EXISTS health_checked_at timestamptz;
ALTER TABLE owner_providers ADD COLUMN IF NOT EXISTS health_probed_at timestamptz;
ALTER TABLE owner_providers DROP CONSTRAINT IF EXISTS owner_providers_health_state_check;
ALTER TABLE owner_providers ADD CONSTRAINT owner_providers_health_state_check
    CHECK (health_state IN ('', 'ok', 'failing'));
ALTER TABLE owners ADD COLUMN IF NOT EXISTS provider_alerts_enabled boolean NOT NULL DEFAULT true;
