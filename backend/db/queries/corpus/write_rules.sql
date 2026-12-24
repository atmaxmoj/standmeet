-- name: UpsertWriteRule :one
-- rules.set: create the rule, or replace the rule with that id. created_at is kept on a replace.
INSERT INTO write_rules (owner_id, id, kind, surfaces, scope, lang, level, message, spec, enabled)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (owner_id, id) DO UPDATE SET
    kind = EXCLUDED.kind, surfaces = EXCLUDED.surfaces, scope = EXCLUDED.scope,
    lang = EXCLUDED.lang, level = EXCLUDED.level, message = EXCLUDED.message,
    spec = EXCLUDED.spec, enabled = EXCLUDED.enabled, updated_at = now()
RETURNING *;

-- name: ListWriteRules :many
-- Every rule of the owner, oldest first. The set is capped (200), so one read is the whole set.
SELECT * FROM write_rules WHERE owner_id = $1 ORDER BY created_at ASC, id ASC;

-- name: CountWriteRules :one
SELECT count(*)::int FROM write_rules WHERE owner_id = $1;

-- name: DeleteWriteRule :execrows
DELETE FROM write_rules WHERE owner_id = $1 AND id = $2;

-- name: InsertWriteRuleLog :exec
INSERT INTO write_rule_log (owner_id, rule, level, operation, surface, client, outcome, found, line, entry)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);

-- name: ListWriteRuleLog :many
-- rules.log: newest first, one keyset page. An empty rule lists every rule's rows.
SELECT * FROM write_rule_log
WHERE owner_id = sqlc.arg(owner_id)
  AND (sqlc.arg(rule)::text = '' OR rule = sqlc.arg(rule)::text)
  AND (sqlc.narg(after_at)::timestamptz IS NULL
       OR (at, id) < (sqlc.narg(after_at)::timestamptz, sqlc.narg(after_id)::uuid))
ORDER BY at DESC, id DESC
LIMIT sqlc.arg(page_rows);

-- name: PruneWriteRuleLog :exec
-- The log keeps 90 days.
DELETE FROM write_rule_log WHERE owner_id = $1 AND at < now() - interval '90 days';

-- name: WriteRuleLogCounts :many
-- The rules page: for each rule, how many writes it refused and how many findings it let through
-- in the last 30 days.
SELECT rule, outcome, count(*)::int AS n
FROM write_rule_log
WHERE owner_id = $1 AND at >= now() - interval '30 days'
GROUP BY rule, outcome;
