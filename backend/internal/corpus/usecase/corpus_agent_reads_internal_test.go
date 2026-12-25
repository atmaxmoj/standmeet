package usecase

import (
	"encoding/json"
	"strings"
	"testing"
)

const (
	manyNotes = 300
	longLine  = 2000
)

// TestStripMarkdownKeepsProseBetweenQuotedFences — a bilingual essay keeps its code fences inside
// `> >` panes. The strip paired the backticks of one fence with the next one and deleted the prose
// between them (prod 2026-12-25: 11 KB left of an 82 KB essay).
func TestStripMarkdownKeepsProseBetweenQuotedFences(t *testing.T) {
	t.Parallel()
	fence := "> > ```mermaid\n> > graph LR\n> > ```\n"
	got := StripMarkdown(fence + "> > kept prose with `code` in it\n" + fence)
	if got != "kept prose with code in it" {
		t.Fatalf("got %q", got)
	}
}

// TestGrepClipShowsTheMatch — a paragraph is one line; clipping it from its start hid the match.
func TestGrepClipShowsTheMatch(t *testing.T) {
	t.Parallel()
	re, err := CompileGrep(&GrepRequest{Pattern: "needle", Fixed: true})
	if err != nil {
		t.Fatalf("compile: %v", err)
	}
	pad := strings.Repeat("字", longLine)
	lines, _ := GrepBody(re, pad+"needle"+pad)
	if len(lines) != 1 || !strings.Contains(lines[0].Text, "needle") {
		t.Fatalf("the clipped line does not show the match: %v", lines)
	}
}

// TestGrepResultFitsTheTurn — one common word matched hundreds of notes and returned 180 KB, more
// than the agent's window. Every note is still named; only the quoted lines are budgeted.
func TestGrepResultFitsTheTurn(t *testing.T) {
	t.Parallel()
	hits := make([]GrepHit, 0, manyNotes)
	for range manyNotes {
		line := GrepLine{No: 1, Text: strings.Repeat("z", grepLineWidth)}
		hits = append(hits, GrepHit{
			Path: "p", Title: "t", Genre: "wiki", Total: 1, Lines: []GrepLine{line},
		})
	}
	out := marshalGrepHits(hits)
	var rows []grepRowWire
	if err := json.Unmarshal([]byte(out), &rows); err != nil {
		t.Fatalf("wire: %v", err)
	}
	if len(rows) != manyNotes {
		t.Fatalf("%d notes named, want all %d", len(rows), manyNotes)
	}
	if quoted := strings.Count(out, "z"); quoted > grepLinesBudget {
		t.Fatalf("%d bytes of lines, budget %d", quoted, grepLinesBudget)
	}
}
