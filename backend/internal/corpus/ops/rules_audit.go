// rules_audit.go — rules.audit: the stored entries that break the rules as they are now
// (docs/design/writing-guides-and-rules.md, section 5.2).
//
// A rule added today does not refuse an entry stored yesterday. The audit shows that debt. It
// stores no finding: each call reads one page of entries and checks them against the current
// rules, so the answer cannot be stale.
//
// ponytail: one call scans one page of entries, so a page may list fewer entries than its size
// (or none) and still have a next_cursor. A writing is not audited here; it is checked when it
// is saved. Add a stored findings index if the corpus outgrows a page-by-page scan.

package ops

import (
	"context"
	"encoding/json"

	"github.com/atmaxmoj/standmeet/internal/corpus/entity"
	"github.com/atmaxmoj/standmeet/internal/corpus/repo"
	"github.com/atmaxmoj/standmeet/internal/corpus/usecase"
	fp "github.com/atmaxmoj/standmeet/internal/infra/facadeparity"
	"github.com/atmaxmoj/standmeet/internal/infra/paging"
	"github.com/atmaxmoj/standmeet/internal/infra/textrules"
)

// RuleAuditOps — rules.audit.
func RuleAuditOps(deps usecase.Deps) []fp.Op {
	return []fp.Op{{
		ID: "rules.audit", Kind: fp.Read, Reach: fp.OwnerRead(),
		InputSchema: paging.Schema(ruleAuditFilters),
		Description: "The stored entries that break the owner's rules as the rules are now, " +
			"each with its findings. Use it after a rule changes. One call checks one page " +
			"of entries: follow next_cursor until it is absent. surface is wiki, output, " +
			"subjectivity or raw.",
		Invoke: auditRules(deps),
	}}
}

var ruleAuditFilters = json.RawMessage(`{
	"type":"object",
	"properties":{"surface":{"type":"string",
		"description":"wiki, output, subjectivity or raw."}},
	"required":["surface"]
}`)

// auditedEntry — one entry that breaks a rule.
type auditedEntry struct {
	Path     *string             `json:"path"`
	Genre    string              `json:"genre"`
	ID       string              `json:"id"`
	Title    string              `json:"title"`
	Findings []textrules.Finding `json:"findings"`
}

func auditRules(deps usecase.Deps) fp.Invoke {
	return func(ctx context.Context, ownerID string, raw json.RawMessage) (json.RawMessage, error) {
		return auditOnePage(ctx, deps, ownerID, raw)
	}
}

// auditOnePage — one page of a genre's entries, checked against the rules as they are now.
func auditOnePage(
	ctx context.Context, deps usecase.Deps, ownerID string, raw json.RawMessage,
) (json.RawMessage, error) {
	in, perr := paging.ParseArgs[ruleListArgs](raw)
	if perr != nil {
		return nil, fp.BadInput("invalid arguments: " + perr.Error())
	}
	if gerr := requireGenre(in.Filter.Surface); gerr != nil {
		return nil, fp.BadInput("surface must be wiki, output, subjectivity or raw")
	}
	checker, err := usecase.LoadRuleChecker(ctx, deps, ownerID, in.Filter.Surface)
	if err != nil {
		return nil, fp.OpErr("rules.audit", err)
	}
	entries, err := auditPage(ctx, deps, ownerID, in.Filter.Surface, in.Req)
	if err != nil {
		return nil, corpusErr(err)
	}
	return json.Marshal(paging.Page[auditedEntry]{
		Items: brokenEntries(checker, entries.Items), NextCursor: entries.NextCursor,
	})
}

// auditPage — one page of a genre's entries with their bodies. The list operation's rows carry
// a preview for wiki and output; the audit reads the whole text.
func auditPage(
	ctx context.Context, deps usecase.Deps, ownerID, genre string, req paging.Request,
) (paging.Page[corpusItemOut], error) {
	f := repo.NoteFilter{}
	switch genre {
	case genreRaw:
		p, err := deps.Raw.ListPage(ctx, ownerID, f, req)
		return pageItems(p, err, rawItem)
	case genreWiki:
		p, err := deps.Wiki.ListPage(ctx, ownerID, f, req)
		return pageItems(p, err, func(w *entity.Wiki, path string) corpusItemOut {
			item := wikiItem(w, path)
			item.Body = w.Body()
			return item
		})
	case genreSubjectivity:
		p, err := deps.Subjectivity.ListPage(ctx, ownerID, f, req)
		return pageItems(p, err, subjectivityPathItem)
	default:
		p, err := deps.Output.ListPage(ctx, ownerID, f, req)
		return pageItems(p, err, func(o *entity.Output, path string) corpusItemOut {
			item := outputItem(o, path)
			item.Body = o.Body()
			return item
		})
	}
}

// brokenEntries — the entries of one page that have a finding.
func brokenEntries(checker *usecase.RuleChecker, entries []corpusItemOut) []auditedEntry {
	out := []auditedEntry{}
	for i := range entries {
		e := &entries[i]
		res := checker.Check(&textrules.Doc{Title: e.Title, Body: e.Body})
		if len(res.Findings) == 0 {
			continue
		}
		out = append(out, auditedEntry{
			Genre: e.Genre, ID: e.ID, Title: e.Title, Path: e.Path, Findings: res.Findings,
		})
	}
	return out
}
