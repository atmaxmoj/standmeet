// corpus_grep_wire.go — corpus_grep's result as the agent reads it.

package usecase

import (
	"cmp"
	"encoding/json"
	"slices"
)

// grepLinesBudget — the most bytes of matching lines one result quotes. Never-miss still holds:
// past it a note is named with its match count and no lines. A common word used to return 180 KB
// and push everything the agent had read out of its window (prod 2026-12-25).
const grepLinesBudget = 16000

// grepRowWire — one hit. Lines are the raw lines (numbered), since the answer is "it's on
// this line"; Matches is the total match count in the note (Lines may carry only the first few).
type grepRowWire struct {
	Path    string         `json:"path"`
	Title   string         `json:"title"`
	Genre   string         `json:"genre"`
	Lines   []grepLineWire `json:"lines"`
	Matches int            `json:"matches"`
}

type grepLineWire struct {
	Text string `json:"text"`
	Line int    `json:"line"`
}

// marshalGrepHits — every note, most matches first; lines are quoted until grepLinesBudget is
// spent.
func marshalGrepHits(hits []GrepHit) string {
	ordered := slices.Clone(hits)
	slices.SortStableFunc(ordered, func(a, b GrepHit) int { return cmp.Compare(b.Total, a.Total) })
	rows := make([]grepRowWire, 0, len(ordered))
	left := grepLinesBudget
	for i := range ordered {
		lines := linesWithin(ordered[i].Lines, left)
		left -= linesSize(lines)
		rows = append(rows, grepRowWire{
			Path: ordered[i].Path, Title: ordered[i].Title, Genre: ordered[i].Genre,
			Matches: ordered[i].Total, Lines: toGrepLines(lines),
		})
	}
	out, err := json.Marshal(rows)
	if err != nil {
		return errJSON("marshal grep hits")
	}
	return string(out)
}

// linesWithin — the first lines that fit in budget bytes.
func linesWithin(lines []GrepLine, budget int) []GrepLine {
	for i := range lines {
		budget -= len(lines[i].Text)
		if budget < 0 {
			return lines[:i]
		}
	}
	return lines
}

func linesSize(lines []GrepLine) int {
	size := 0
	for i := range lines {
		size += len(lines[i].Text)
	}
	return size
}

func toGrepLines(lines []GrepLine) []grepLineWire {
	out := make([]grepLineWire, 0, len(lines))
	for i := range lines {
		out = append(out, grepLineWire{Line: lines[i].No, Text: lines[i].Text})
	}
	return out
}
