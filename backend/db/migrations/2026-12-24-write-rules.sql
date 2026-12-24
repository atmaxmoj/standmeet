-- 2026-12-24-write-rules.sql — the owner's writing rules
-- (docs/design/writing-guides-and-rules.md, section 4). Reentrant: safe to run on a database that
-- already has it.
--
-- A rule is data the instance checks on each write to the corpus. Two tables, both new; no
-- existing table changes, so an instance with no rule behaves as before.
--
--   write_rules    — one row per rule; the current state only.
--   write_rule_log — one row per finding at a write entry: what the owner watches the gate by.
-- events: none (the rule log is this table's own record; no consumer)
CREATE TABLE IF NOT EXISTS write_rules (
    owner_id   uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    id         text        NOT NULL,
    kind       text        NOT NULL,
    surfaces   text[]      NOT NULL,
    scope      text        NOT NULL DEFAULT 'body',
    lang       text        NOT NULL DEFAULT '',
    level      text        NOT NULL,
    message    text        NOT NULL,
    spec       jsonb       NOT NULL DEFAULT '{}',
    enabled    boolean     NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, id)
);

-- events: none (a log; nothing reacts to it)
CREATE TABLE IF NOT EXISTS write_rule_log (
    id        uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id  uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    at        timestamptz NOT NULL DEFAULT now(),
    rule      text        NOT NULL,
    level     text        NOT NULL,
    operation text        NOT NULL,
    surface   text        NOT NULL,
    client    text        NOT NULL DEFAULT '',
    outcome   text        NOT NULL,
    found     text        NOT NULL DEFAULT '',
    line      integer     NOT NULL DEFAULT 0,
    entry     text        NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS write_rule_log_owner_at ON write_rule_log (owner_id, at DESC, id DESC);
