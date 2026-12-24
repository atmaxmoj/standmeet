// write_rules.go — the gate: one function checks a text against the owner's rules, and the dry
// run and every write entry call it (docs/design/writing-guides-and-rules.md, sections 3.4, 6).

package usecase

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"

	"github.com/atmaxmoj/standmeet/internal/corpus/entity"
	"github.com/atmaxmoj/standmeet/internal/corpus/repo"
	"github.com/atmaxmoj/standmeet/internal/infra/textrules"
)

// MaxWriteRules — the most rules an owner may hold (design section 4.4).
const MaxWriteRules = 200

// Outcomes in the rule log.
const (
	RuleOutcomeRejected = "rejected"
	RuleOutcomeStored   = "stored"
)

// Surfaces a rule may name: the genres of the corpus, and a writing.
var ruleSurfaces = []string{"wiki", "output", "writing", "subjectivity", "raw"}

// ErrRuleSurface, ErrRuleLimit, ErrRuleNotFound — refusals of rules.set and rules.delete.
var (
	ErrRuleSurface  = errors.New("surfaces must be among wiki, output, writing, subjectivity, raw")
	ErrRuleLimit    = fmt.Errorf("an owner holds %d rules at most", MaxWriteRules)
	ErrRuleNotFound = errors.New("no such rule")
)

// RuleViolationError — a write that a hard rule refuses. Its text is what the caller reads:
// every finding, and how to fix each one.
type RuleViolationError struct {
	Text string
}

func (v *RuleViolationError) Error() string { return v.Text }

// RuleWrite — one write as the gate sees it.
type RuleWrite struct {
	OwnerID   string
	Operation string
	Surface   string
	Client    string
	Title     string
	Body      string
	Excerpt   string
}

// TextGate — the check a promotion runs on the entry it is about to create. A promotion reads
// its body from the source entry, so only the use case has the text; the operation hands the
// gate in. nil = no check.
type TextGate func(ctx context.Context, title, body string) error

func (g TextGate) pass(ctx context.Context, title, body string) error {
	if g == nil {
		return nil
	}
	return g(ctx, title, body)
}

// RulesReceipt — what an accepted write reports: how many rules read the text, and the finding
// of each soft rule it breaks.
type RulesReceipt struct {
	Soft    []textrules.Finding `json:"soft"`
	Checked int                 `json:"checked"`
}

// WriteRules — the owner's rule store. It is reached from the note-ref repo because Deps is at
// the size the linter lets a function take by value: a ninth field would make every corpus
// function take Deps by pointer. nil when the wiring has no note refs (a read-only face).
func WriteRules(deps Deps) *repo.WriteRuleRepo {
	return repo.WriteRulesOf(deps.NoteRefs)
}

// SetWriteRule — store a rule: normalized, validated, and inside the owner's limit.
func SetWriteRule(
	ctx context.Context, deps Deps, ownerID string, rule *textrules.Rule,
) (textrules.Rule, error) {
	rule.Normalize()
	if err := rule.Validate(); err != nil {
		return textrules.Rule{}, fmt.Errorf("set write rule: %w", err)
	}
	if !knownSurfaces(rule.Surfaces) {
		return textrules.Rule{}, ErrRuleSurface
	}
	if err := roomForRule(ctx, deps, ownerID, rule.ID); err != nil {
		return textrules.Rule{}, err
	}
	return WriteRules(deps).Set(ctx, ownerID, rule)
}

func knownSurfaces(surfaces []string) bool {
	for _, s := range surfaces {
		if !slices.Contains(ruleSurfaces, s) {
			return false
		}
	}
	return true
}

// roomForRule — a new id needs room under the limit; replacing an existing rule does not.
func roomForRule(ctx context.Context, deps Deps, ownerID, id string) error {
	rules, err := WriteRules(deps).List(ctx, ownerID)
	if err != nil {
		return err
	}
	isSame := func(r textrules.Rule) bool { return r.ID == id }
	if len(rules) >= MaxWriteRules && !slices.ContainsFunc(rules, isSame) {
		return ErrRuleLimit
	}
	return nil
}

// DeleteWriteRule — remove a rule.
func DeleteWriteRule(ctx context.Context, deps Deps, ownerID, id string) error {
	gone, err := WriteRules(deps).Delete(ctx, ownerID, id)
	if err != nil {
		return err
	}
	if !gone {
		return ErrRuleNotFound
	}
	return nil
}

// CheckText — the owner's rules of this surface, run on a text. It writes nothing and logs
// nothing: rules.check is this function, and a write entry is this function plus the log.
func CheckText(ctx context.Context, deps Deps, w *RuleWrite) (textrules.Result, error) {
	checker, err := LoadRuleChecker(ctx, deps, w.OwnerID, w.Surface)
	if err != nil {
		return textrules.Result{}, err
	}
	return checker.Check(&textrules.Doc{Title: w.Title, Body: w.Body, Excerpt: w.Excerpt}), nil
}

// RuleChecker — the owner's rules of one surface, read once. A write checks one text with it;
// the audit checks a page of stored entries with it.
type RuleChecker struct {
	titles  map[string]bool
	surface string
	rules   []textrules.Rule
}

// LoadRuleChecker — read the rules, and the owner's titles when a rule of this surface needs
// them. With no rule store wired the checker passes every text.
func LoadRuleChecker(
	ctx context.Context, deps Deps, ownerID, surface string,
) (*RuleChecker, error) {
	checker := &RuleChecker{surface: surface}
	store := WriteRules(deps)
	if store == nil {
		return checker, nil
	}
	rules, err := store.List(ctx, ownerID)
	if err != nil {
		return nil, err
	}
	checker.rules = rules
	if needsTitles(rules, surface) {
		if checker.titles, err = ownerTitles(ctx, deps, ownerID); err != nil {
			return nil, err
		}
	}
	return checker, nil
}

// Check — the findings of one text.
func (c *RuleChecker) Check(doc *textrules.Doc) textrules.Result {
	doc.Titles = c.titles
	return textrules.Check(c.rules, c.surface, doc)
}

// needsTitles — only a builtin check reads the owner's titles; a write with no such rule does
// not pay for the read.
func needsTitles(rules []textrules.Rule, surface string) bool {
	return slices.ContainsFunc(rules, func(r textrules.Rule) bool {
		return r.Enabled && r.Kind == textrules.KindBuiltin && slices.Contains(r.Surfaces, surface)
	})
}

// ownerTitles — every title and alias a `[[link]]` may resolve to, lower-cased.
func ownerTitles(ctx context.Context, deps Deps, ownerID string) (map[string]bool, error) {
	rows, err := deps.NoteRefs.OwnerNoteTitles(ctx, ownerID)
	if err != nil {
		return nil, fmt.Errorf("titles for link check: %w", err)
	}
	out := make(map[string]bool, len(rows))
	for i := range rows {
		out[strings.ToLower(rows[i].Title)] = true
		for _, alias := range rows[i].Aliases {
			out[strings.ToLower(alias)] = true
		}
	}
	return out, nil
}

// GuardWrite — the gate at a write entry. A hard finding refuses the write: the findings are
// logged as rejected and the error carries all of them. Otherwise the receipt comes back and the
// caller stores the entry, then calls LogStored with its id.
func GuardWrite(ctx context.Context, deps Deps, w *RuleWrite) (RulesReceipt, error) {
	res, err := CheckText(ctx, deps, w)
	if err != nil {
		return RulesReceipt{}, err
	}
	if !res.HasHard() {
		return RulesReceipt{Checked: res.Checked, Soft: res.Findings}, nil
	}
	logFindings(ctx, deps, w.OwnerID, w.logRows(res.Findings, RuleOutcomeRejected, ""))
	return RulesReceipt{}, &RuleViolationError{Text: RejectionText(w.Surface, res.Findings)}
}

// LogStored — record the soft findings of a text that was stored.
func LogStored(
	ctx context.Context, deps Deps, w *RuleWrite, entryID string, soft []textrules.Finding,
) {
	logFindings(ctx, deps, w.OwnerID, w.logRows(soft, RuleOutcomeStored, entryID))
}

// logRows — the findings of this write as log rows.
func (w *RuleWrite) logRows(found []textrules.Finding, outcome, entry string) []repo.RuleLogRow {
	rows := make([]repo.RuleLogRow, 0, len(found))
	for i := range found {
		f := &found[i]
		rows = append(rows, repo.RuleLogRow{
			Rule: f.Rule, Level: f.Level, Operation: w.Operation, Surface: w.Surface,
			Client: w.Client, Outcome: outcome, Found: f.Found, Line: f.Line, Entry: entry,
		})
	}
	return rows
}

// logFindings — the log is the owner's view of the gate, not part of the write: a log that
// cannot be written does not fail the write (or un-refuse a refusal).
func logFindings(ctx context.Context, deps Deps, ownerID string, rows []repo.RuleLogRow) {
	store := WriteRules(deps)
	if store == nil || len(rows) == 0 {
		return
	}
	if err := store.AppendLog(ctx, ownerID, rows); err != nil {
		slog.Default().Warn("write rules: log findings (non-fatal)", "err", err)
	}
}

// gatedRaw — the raw entry a promotion reads, after the gate passed the wiki entry it becomes.
func gatedRaw(ctx context.Context, deps Deps, in *PromoteInput) (entity.Raw, error) {
	raw, err := loadRawForPromote(ctx, deps, in)
	if err != nil {
		return raw, err
	}
	return raw, in.Gate.pass(ctx, in.Title, raw.Body())
}

// gatedWiki — the wiki entry a promotion reads, after the gate passed the output it becomes.
func gatedWiki(ctx context.Context, deps Deps, in *PromoteToOutputInput) (entity.Wiki, error) {
	wiki, err := loadWikiForPromote(ctx, deps, in.OwnerID, in.WikiID)
	if err != nil {
		return wiki, err
	}
	return wiki, in.Gate.pass(ctx, in.Title, wiki.Body())
}
