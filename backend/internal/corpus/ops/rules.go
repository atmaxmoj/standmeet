// rules.go — the owner's writing rules as operations: list, check, set, delete, log
// (docs/design/writing-guides-and-rules.md, section 5.2).
//
// Reading a rule and checking a text are reads. Changing a rule changes what the instance
// enforces, so it needs the authority class: a hosted app (read + write) is checked by the rules
// and cannot change them.

package ops

import (
	"context"
	"encoding/json"
	"errors"
	"slices"

	"github.com/atmaxmoj/standmeet/internal/corpus/i18n"
	"github.com/atmaxmoj/standmeet/internal/corpus/repo"
	"github.com/atmaxmoj/standmeet/internal/corpus/usecase"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	"github.com/atmaxmoj/standmeet/internal/infra/paging"
	"github.com/atmaxmoj/standmeet/internal/infra/textrules"
)

// RuleOps — rules.list / rules.check / rules.log (reads) and rules.set / rules.delete.
func RuleOps(deps usecase.Deps) []fp.Op {
	return append(ruleReadOps(deps), fp.Op{
		ID: "rules.set", Kind: fp.Action, Danger: fp.DangerAuthority, Reach: fp.OwnerAction(),
		InputSchema: ruleSetSchema,
		Description: "Create a writing rule, or replace the rule with that id. Send the " +
			"whole rule. kind forbid / require take spec.phrases or spec.pattern (RE2); " +
			"limit takes spec.unit, spec.per and spec.min or spec.max; builtin takes " +
			"spec.check: links_resolve, heading_order, footnotes_paired, or citations " +
			"with spec.style chicago-notes, apa or mla.",
		Invoke: setRule(deps),
	}, fp.Op{
		ID: "rules.delete", Kind: fp.Action, Danger: fp.DangerAuthority,
		Reach: fp.OwnerAction(), InputSchema: ruleIDSchema,
		Description: "Delete a writing rule. To stop a rule and keep it, set enabled false.",
		Invoke:      deleteRule(deps),
	})
}

func ruleReadOps(deps usecase.Deps) []fp.Op {
	return []fp.Op{{
		ID: "rules.list", Kind: fp.Read, Reach: fp.OwnerRead(),
		InputSchema: paging.Schema(ruleListFilters),
		Description: "The owner's writing rules: what the instance checks on each write. " +
			"Each rule says where it applies (surfaces), what it reads (scope, lang), whether " +
			"it refuses the write (level hard) or reports (level soft), and what to do " +
			"(message). Read them before you write a long text.",
		Invoke: listRules(deps),
	}, {
		ID: "rules.check", Kind: fp.Read, Reach: fp.OwnerRead(), InputSchema: ruleCheckSchema,
		Description: "Check a text against the owner's rules and write nothing. It returns " +
			"the findings that the write would return: acceptable is false when a hard " +
			"rule would refuse the write.",
		Invoke: checkRules(deps),
	}, {
		ID: "rules.log", Kind: fp.Read, Reach: fp.OwnerRead(),
		InputSchema: paging.Schema(ruleLogFilters),
		Description: "The findings at write entries, newest first: which rule, which " +
			"operation and client, whether the write was rejected or stored, and the text " +
			"that was found. The log keeps 90 days.",
		Invoke: listRuleLog(deps),
	}}
}

var (
	ruleListFilters = json.RawMessage(`{
		"type":"object",
		"properties":{"surface":{"type":"string",
			"description":"Only this surface: wiki, output, writing, subjectivity, raw."}}
	}`)

	ruleLogFilters = json.RawMessage(`{
		"type":"object",
		"properties":{"rule":{"type":"string","description":"Only this rule's rows."}}
	}`)

	ruleCheckSchema = json.RawMessage(`{
		"type":"object",
		"properties":{
			"surface":{"type":"string",
				"description":"What the text will be: wiki, output, writing, subjectivity or raw."},
			"title":{"type":"string"},
			"body":{"type":"string","description":"The markdown body."},
			"excerpt":{"type":"string","description":"writing only."}
		},
		"required":["surface","body"]
	}`)

	ruleIDSchema = json.RawMessage(`{
		"type":"object","properties":{"id":{"type":"string"}},"required":["id"]
	}`)

	ruleSetSchema = json.RawMessage(`{
		"type":"object",
		"properties":{
			"id":{"type":"string",
				"description":"lowercase letters, digits and hyphens; the name a finding cites"},
			"kind":{"type":"string","enum":["forbid","require","limit","builtin"]},
			"surfaces":{"type":"array","items":{"type":"string"},
				"description":"wiki, output, writing, subjectivity, raw. At least one."},
			"scope":{"type":"string","enum":["title","body","excerpt"],
				"description":"Default body."},
			"lang":{"type":"string",
				"description":"Read only the panes of this language (en, zh). Omitted = all text."},
			"level":{"type":"string","enum":["hard","soft"],
				"description":"hard refuses the write; soft stores it and reports."},
			"message":{"type":"string","description":"What the writer must do. One instruction."},
			"spec":{"type":"object","description":"The parameters of the kind."},
			"enabled":{"type":"boolean","description":"Default true."}
		},
		"required":["id","kind","surfaces","level","message","spec"]
	}`)
)

// ruleOut — a rule on the wire, with what the gate did under it in the last 30 days.
type ruleOut struct {
	textrules.Rule

	Rejected30d int `json:"rejected_30d"`
	Stored30d   int `json:"stored_30d"`
}

type ruleListArgs struct {
	Surface string `json:"surface"`
}

func listRules(deps usecase.Deps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		in, perr := paging.ParseArgs[ruleListArgs](raw)
		if perr != nil {
			return nil, fp.BadInput("invalid arguments: " + perr.Error())
		}
		store := usecase.WriteRules(deps)
		rules, err := store.List(ctx, ownerID)
		if err != nil {
			return nil, fp.OpErr("rules.list", err)
		}
		counts, err := store.LogCounts(ctx, ownerID)
		if err != nil {
			return nil, fp.OpErr("rules.list", err)
		}
		items := rulesOut(rules, counts, in.Filter.Surface)
		total := int32(min(len(items), usecase.MaxWriteRules))
		return json.Marshal(paging.Page[ruleOut]{Items: items}.WithTotal(total))
	}
}

// rulesOut — the rules of one surface ("" = all), each with its 30-day counts. The set is capped
// at one page, so the answer is the whole set.
func rulesOut(rules []textrules.Rule, counts []repo.RuleLogCount, surface string) []ruleOut {
	out := make([]ruleOut, 0, len(rules))
	for i := range rules {
		if surface != "" && !slices.Contains(rules[i].Surfaces, surface) {
			continue
		}
		item := ruleOut{Rule: rules[i]}
		item.Rejected30d = countFor(counts, rules[i].ID, usecase.RuleOutcomeRejected)
		item.Stored30d = countFor(counts, rules[i].ID, usecase.RuleOutcomeStored)
		out = append(out, item)
	}
	return out
}

func countFor(counts []repo.RuleLogCount, rule, outcome string) int {
	for i := range counts {
		if counts[i].Rule == rule && counts[i].Outcome == outcome {
			return counts[i].N
		}
	}
	return 0
}

// ruleCheckArgs — a text and what it will be.
type ruleCheckArgs struct {
	ruleText

	Surface string `json:"surface"`
}

// ruleCheckOut — the dry run's answer: the same findings a write returns, plus the pane
// structure diagnostics, so one call covers both gates.
type ruleCheckOut struct {
	Findings    []textrules.Finding `json:"findings"`
	Diagnostics []i18n.Diagnostic   `json:"diagnostics"`
	Checked     int                 `json:"checked"`
	Acceptable  bool                `json:"acceptable"`
}

func checkRules(deps usecase.Deps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		var in ruleCheckArgs
		if err := json.Unmarshal(raw, &in); err != nil {
			return nil, fp.BadInput("invalid arguments: " + err.Error())
		}
		if err := fp.RequireArgs([2]string{"surface", in.Surface}); err != nil {
			return nil, err
		}
		res, err := usecase.CheckText(ctx, deps, &usecase.RuleWrite{
			OwnerID: ownerID, Surface: in.Surface,
			Title: in.Title, Body: in.Body, Excerpt: in.Excerpt,
		})
		if err != nil {
			return nil, fp.OpErr("rules.check", err)
		}
		ds := i18n.Validate(nil, in.Body)
		return json.Marshal(ruleCheckOut{
			Findings: res.Findings, Checked: res.Checked, Diagnostics: nonNilDiagnostics(ds),
			Acceptable: !res.HasHard() && !i18n.HasError(ds),
		})
	}
}

func setRule(deps usecase.Deps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		rule := textrules.Rule{Enabled: true} // omitted enabled means on
		if err := json.Unmarshal(raw, &rule); err != nil {
			return nil, fp.BadInput("invalid arguments: " + err.Error())
		}
		stored, err := usecase.SetWriteRule(ctx, deps, ownerID, &rule)
		if err != nil {
			return nil, ruleOpErr("rules.set", err)
		}
		return json.Marshal(stored)
	}
}

// ruleDeleted — the receipt of rules.delete.
type ruleDeleted struct {
	ID      string `json:"id"`
	Deleted bool   `json:"deleted"`
}

func deleteRule(deps usecase.Deps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		var in ruleDeleted
		if err := json.Unmarshal(raw, &in); err != nil {
			return nil, fp.BadInput("invalid arguments: " + err.Error())
		}
		if err := fp.RequireArgs([2]string{"id", in.ID}); err != nil {
			return nil, err
		}
		if err := usecase.DeleteWriteRule(ctx, deps, ownerID, in.ID); err != nil {
			return nil, ruleOpErr("rules.delete", err)
		}
		return json.Marshal(ruleDeleted{ID: in.ID, Deleted: true})
	}
}

// ruleInputErrs — a rule that cannot be stored is the caller's input, and the reason is the text
// it needs (the compiler's message for a pattern, the name of the field).
var ruleInputErrs = []error{textrules.ErrInvalid, usecase.ErrRuleSurface, usecase.ErrRuleLimit}

func ruleOpErr(op string, err error) error {
	if slices.ContainsFunc(ruleInputErrs, func(bad error) bool { return errors.Is(err, bad) }) {
		return fp.BadInput(err.Error())
	}
	if errors.Is(err, usecase.ErrRuleNotFound) {
		return fp.Coded(fp.NotFound(err.Error()), "rule_not_found")
	}
	return fp.OpErr(op, err)
}

type ruleLogArgs struct {
	Rule string `json:"rule"`
}

func listRuleLog(deps usecase.Deps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		in, perr := paging.ParseArgs[ruleLogArgs](raw)
		if perr != nil {
			return nil, fp.BadInput("invalid arguments: " + perr.Error())
		}
		page, err := usecase.WriteRules(deps).LogPage(ctx, ownerID, in.Filter.Rule, in.Req)
		if errors.Is(err, paging.ErrBadCursor) {
			return nil, fp.BadInput("bad cursor")
		}
		if err != nil {
			return nil, fp.OpErr("rules.log", err)
		}
		return json.Marshal(page)
	}
}
