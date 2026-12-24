// rules_gate.go — the owner's writing rules at a write entry
// (docs/design/writing-guides-and-rules.md, section 6).
//
// The check runs before the database write and inside the operation, so every face that reaches
// the operation (a signed key, a connector token, the admin panel) gets the same result, and a
// caller has no other way to store the entry.

package ops

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/atmaxmoj/standmeet/internal/corpus/repo"
	"github.com/atmaxmoj/standmeet/internal/corpus/usecase"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
)

// ruleGate — one write's pass through the gate: check before the write, record after it.
type ruleGate struct {
	deps    usecase.Deps
	write   usecase.RuleWrite
	receipt usecase.RulesReceipt
	ran     bool
}

// newRuleGate — the gate for one operation on one surface. The surface of a corpus entry is its
// genre; a genre no rule may name (a post) finds no rule and passes.
func newRuleGate(ctx context.Context, deps usecase.Deps, ownerID, op, surface string) *ruleGate {
	return &ruleGate{deps: deps, write: usecase.RuleWrite{
		OwnerID: ownerID, Operation: op, Surface: surface, Client: fp.ClientFrom(ctx),
	}}
}

// ruleText — the three parts of an entry a rule may read.
type ruleText struct {
	Title   string `json:"title"`
	Body    string `json:"body"`
	Excerpt string `json:"excerpt"`
}

// check — refuse the write on a hard finding; otherwise keep the receipt for stored.
func (g *ruleGate) check(ctx context.Context, t ruleText) error {
	g.write.Title, g.write.Body, g.write.Excerpt = t.Title, t.Body, t.Excerpt
	receipt, err := usecase.GuardWrite(ctx, g.deps, &g.write)
	if err != nil {
		return err
	}
	g.receipt, g.ran = receipt, true
	return nil
}

// stored — the entry was written: log its soft findings against its id and hand back the receipt.
// nil when the gate never ran (the operation wrote without a text to check).
func (g *ruleGate) stored(ctx context.Context, entryID string) *usecase.RulesReceipt {
	if !g.ran {
		return nil
	}
	usecase.LogStored(ctx, g.deps, &g.write, entryID, g.receipt.Soft)
	return &g.receipt
}

// gatedEntry — the two checks of a corpus entry before it is written: the pane structure (a
// broken one hides half the note from a reader, with no hint why), then the owner's rules.
func gatedEntry(
	ctx context.Context, deps usecase.Deps, ownerID, op string, in *corpusWriteArgs,
) (*ruleGate, error) {
	if err := guardI18n(in.Body); err != nil {
		return nil, err
	}
	gate := newRuleGate(ctx, deps, ownerID, op, in.Genre)
	if err := gate.check(ctx, ruleText{Title: in.Title, Body: in.Body}); err != nil {
		return nil, writeErr(err)
	}
	return gate, nil
}

// gatedUpdate — an update needs its id, then the same two checks as a create.
func gatedUpdate(
	ctx context.Context, deps usecase.Deps, ownerID string, in *corpusWriteArgs,
) (*ruleGate, error) {
	if err := fp.RequireArgs([2]string{"id", in.ID}); err != nil {
		return nil, err
	}
	return gatedEntry(ctx, deps, ownerID, "corpus.update", in)
}

// gatedWriting — the same two checks for a writing, on the surface "writing". (writing_create
// used to run neither.) The writings wiring carries no corpus deps; the rules and the titles are
// in the database its repo reads.
func gatedWriting(
	ctx context.Context, deps *WritingsDeps, ownerID string, args *writingCreateArgs,
) (*ruleGate, error) {
	if err := guardI18n(args.BodyMD); err != nil {
		return nil, err
	}
	corpus := usecase.Deps{}
	if w := deps.Tx.Writings; w != nil {
		corpus.NoteRefs = repo.NewNoteRefRepo(w.Pool())
	}
	gate := newRuleGate(ctx, corpus, ownerID, "writing_create", "writing")
	text := ruleText{Title: args.Title, Body: args.BodyMD, Excerpt: args.Excerpt}
	if err := gate.check(ctx, text); err != nil {
		return nil, writeErr(err)
	}
	return gate, nil
}

// addRulesReceipt — the receipt of the writing rules on a saved writing, under "rules" as on a
// corpus entry. No receipt (the gate did not run), no field.
func addRulesReceipt(fields map[string]json.RawMessage, rules *usecase.RulesReceipt) {
	if rules == nil {
		return
	}
	if receipt, err := json.Marshal(rules); err == nil {
		fields["rules"] = receipt
	}
}

// ruleRefusal — a refused write as the caller reads it: bad input with the code rule_violation.
// nil when err is not a refusal by a rule.
func ruleRefusal(err error) error {
	var v *usecase.RuleViolationError
	if !errors.As(err, &v) {
		return nil
	}
	return fp.Coded(fp.BadInput(v.Text), "rule_violation")
}

// writeErr — the error of a corpus write: a rule's refusal keeps its own text and code; the rest
// goes through the corpus error classes.
func writeErr(err error) error {
	if refused := ruleRefusal(err); refused != nil {
		return refused
	}
	return corpusErr(err)
}
