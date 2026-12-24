// write_rules.go — the owner's writing rules and the log of their findings
// (docs/design/writing-guides-and-rules.md, sections 4 and 6).

package repo

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/atmaxmoj/standmeet/internal/corpus/db"
	"github.com/atmaxmoj/standmeet/internal/infra/paging"
	"github.com/atmaxmoj/standmeet/internal/infra/pgstore"
	"github.com/atmaxmoj/standmeet/internal/infra/textrules"
)

// WriteRuleRepo — CRUD over write_rules and write_rule_log.
type WriteRuleRepo struct {
	pool *pgstore.Pool
}

// WriteRulesOf — the rule store of the database a note-ref repo reads. The gate needs the store
// wherever an entry is written, and the corpus wiring already carries the note-ref repo to each
// of those places. nil in, nil out.
func WriteRulesOf(refs *NoteRefRepo) *WriteRuleRepo {
	if refs == nil {
		return nil
	}
	return &WriteRuleRepo{pool: refs.pool}
}

// RuleLogRow — one finding at a write entry.
type RuleLogRow struct {
	At        time.Time `json:"at"`
	ID        string    `json:"-"`
	Rule      string    `json:"rule"`
	Level     string    `json:"level"`
	Operation string    `json:"operation"`
	Surface   string    `json:"surface"`
	Client    string    `json:"client"`
	Outcome   string    `json:"outcome"`
	Found     string    `json:"found"`
	Entry     string    `json:"entry"`
	Line      int       `json:"line"`
}

// RuleLogCount — how many rows of one outcome a rule has in the last 30 days.
type RuleLogCount struct {
	Rule    string
	Outcome string
	N       int
}

func ruleOwner(ownerID string) (pgtype.UUID, error) {
	owner, err := pgstore.ParseUUID(ownerID)
	if err != nil {
		return owner, fmt.Errorf(pgstore.ErrParseOwnerIDPrefix, err)
	}
	return owner, nil
}

// Set — create the rule, or replace the rule with that id.
func (r *WriteRuleRepo) Set(
	ctx context.Context, ownerID string, rule *textrules.Rule,
) (textrules.Rule, error) {
	q := db.New(r.pool)
	owner, err := ruleOwner(ownerID)
	if err != nil {
		return textrules.Rule{}, err
	}
	spec, err := json.Marshal(rule.Spec)
	if err != nil {
		return textrules.Rule{}, fmt.Errorf("encode rule spec: %w", err)
	}
	row, err := q.UpsertWriteRule(ctx, db.UpsertWriteRuleParams{
		OwnerID: owner, ID: rule.ID, Kind: rule.Kind, Surfaces: rule.Surfaces,
		Scope: rule.Scope, Lang: rule.Lang, Level: rule.Level, Message: rule.Message,
		Spec: spec, Enabled: rule.Enabled,
	})
	if err != nil {
		return textrules.Rule{}, fmt.Errorf("upsert write rule: %w", err)
	}
	return ruleOf(&row), nil
}

// List — every rule of the owner, oldest first.
func (r *WriteRuleRepo) List(ctx context.Context, ownerID string) ([]textrules.Rule, error) {
	q := db.New(r.pool)
	owner, err := ruleOwner(ownerID)
	if err != nil {
		return nil, err
	}
	rows, err := q.ListWriteRules(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("list write rules: %w", err)
	}
	out := make([]textrules.Rule, 0, len(rows))
	for i := range rows {
		out = append(out, ruleOf(&rows[i]))
	}
	return out, nil
}

// ruleOf — a stored row as a rule. A spec that does not decode leaves the spec empty; the rule
// then finds nothing, and Validate kept such a spec from being stored in the first place.
func ruleOf(row *db.WriteRule) textrules.Rule {
	out := textrules.Rule{
		ID: row.ID, Kind: row.Kind, Surfaces: row.Surfaces, Scope: row.Scope, Lang: row.Lang,
		Level: row.Level, Message: row.Message, Enabled: row.Enabled,
	}
	if err := json.Unmarshal(row.Spec, &out.Spec); err != nil {
		out.Spec = textrules.Spec{}
	}
	return out
}

// Count — how many rules the owner has.
func (r *WriteRuleRepo) Count(ctx context.Context, ownerID string) (int, error) {
	q := db.New(r.pool)
	owner, err := ruleOwner(ownerID)
	if err != nil {
		return 0, err
	}
	n, err := q.CountWriteRules(ctx, owner)
	if err != nil {
		return 0, fmt.Errorf("count write rules: %w", err)
	}
	return int(n), nil
}

// Delete — remove a rule; false when no rule has that id.
func (r *WriteRuleRepo) Delete(ctx context.Context, ownerID, id string) (bool, error) {
	q := db.New(r.pool)
	owner, err := ruleOwner(ownerID)
	if err != nil {
		return false, err
	}
	n, err := q.DeleteWriteRule(ctx, db.DeleteWriteRuleParams{OwnerID: owner, ID: id})
	if err != nil {
		return false, fmt.Errorf("delete write rule: %w", err)
	}
	return n > 0, nil
}

// AppendLog — record findings, and drop rows past the log's 90 days.
func (r *WriteRuleRepo) AppendLog(ctx context.Context, ownerID string, rows []RuleLogRow) error {
	q := db.New(r.pool)
	owner, err := ruleOwner(ownerID)
	if err != nil {
		return err
	}
	for i := range rows {
		row := &rows[i]
		if ierr := q.InsertWriteRuleLog(ctx, db.InsertWriteRuleLogParams{
			OwnerID: owner, Rule: row.Rule, Level: row.Level, Operation: row.Operation,
			Surface: row.Surface, Client: row.Client, Outcome: row.Outcome, Found: row.Found,
			Line: int32(min(row.Line, math.MaxInt32)), Entry: row.Entry,
		}); ierr != nil {
			return fmt.Errorf("insert write rule log: %w", ierr)
		}
	}
	if perr := q.PruneWriteRuleLog(ctx, owner); perr != nil {
		return fmt.Errorf("prune write rule log: %w", perr)
	}
	return nil
}

// LogPage — the log, newest first, one page. An empty rule reads every rule's rows.
func (r *WriteRuleRepo) LogPage(
	ctx context.Context, ownerID, rule string, req paging.Request,
) (paging.Page[RuleLogRow], error) {
	q := db.New(r.pool)
	owner, err := ruleOwner(ownerID)
	if err != nil {
		return paging.Page[RuleLogRow]{}, err
	}
	params := db.ListWriteRuleLogParams{OwnerID: owner, Rule: rule, PageRows: req.Fetch()}
	if cerr := logCursor(&params, req.After); cerr != nil {
		return paging.Page[RuleLogRow]{}, cerr
	}
	rows, err := q.ListWriteRuleLog(ctx, params)
	if err != nil {
		return paging.Page[RuleLogRow]{}, fmt.Errorf("list write rule log: %w", err)
	}
	out := make([]RuleLogRow, 0, len(rows))
	for i := range rows {
		out = append(out, logRowOf(&rows[i]))
	}
	return paging.Cut(out, req, func(row *RuleLogRow) paging.Cursor {
		return paging.Cursor{At: row.At, ID: row.ID}
	}), nil
}

// logCursor — the page's start: the row the last page ended on. No cursor = the newest rows.
func logCursor(params *db.ListWriteRuleLogParams, after *paging.Cursor) error {
	if after == nil {
		return nil
	}
	id, err := pgstore.ParseUUID(after.ID)
	if err != nil {
		return paging.ErrBadCursor
	}
	params.AfterAt, params.AfterID = pgstore.ToTimestamptz(&after.At), id
	return nil
}

func logRowOf(row *db.WriteRuleLog) RuleLogRow {
	return RuleLogRow{
		ID: pgstore.FormatUUID(row.ID), At: row.At.Time, Rule: row.Rule, Level: row.Level,
		Operation: row.Operation, Surface: row.Surface, Client: row.Client,
		Outcome: row.Outcome, Found: row.Found, Line: int(row.Line), Entry: row.Entry,
	}
}

// LogCounts — for each rule and outcome, the rows of the last 30 days.
func (r *WriteRuleRepo) LogCounts(ctx context.Context, ownerID string) ([]RuleLogCount, error) {
	q := db.New(r.pool)
	owner, err := ruleOwner(ownerID)
	if err != nil {
		return nil, err
	}
	rows, err := q.WriteRuleLogCounts(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("count write rule log: %w", err)
	}
	out := make([]RuleLogCount, 0, len(rows))
	for i := range rows {
		row := &rows[i]
		out = append(out, RuleLogCount{Rule: row.Rule, Outcome: row.Outcome, N: int(row.N)})
	}
	return out, nil
}
