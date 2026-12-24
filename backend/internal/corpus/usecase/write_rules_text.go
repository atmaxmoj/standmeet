// write_rules_text.go — the text of a refused write (design section 5.4). An agent reads it, so
// it follows ASD-STE100: every finding at once, each with its place, what was found and the one
// instruction that fixes it.

package usecase

import (
	"fmt"
	"strings"

	"github.com/atmaxmoj/standmeet/internal/infra/textrules"
)

// RejectionText — what a caller reads when a hard rule refuses its write.
func RejectionText(surface string, found []textrules.Finding) string {
	hard := ofLevel(found, textrules.LevelHard)
	soft := ofLevel(found, textrules.LevelSoft)
	lines := []string{fmt.Sprintf(
		"nothing was written. this text breaks %s of the owner for %q:",
		countRules(hard), surface,
	)}
	lines = append(lines, findingLines(hard)...)
	if len(soft) > 0 {
		lines = append(lines,
			"soft rules (these do not block a write; correct them in the same edit):")
		lines = append(lines, findingLines(soft)...)
	}
	lines = append(lines, "correct the text and send the write again. "+
		"rules.check runs the same check and writes nothing.")
	return strings.Join(lines, "\n")
}

func ofLevel(found []textrules.Finding, level string) []textrules.Finding {
	out := make([]textrules.Finding, 0, len(found))
	for i := range found {
		if found[i].Level == level {
			out = append(out, found[i])
		}
	}
	return out
}

// countRules — "1 hard rule" / "2 hard rules": distinct rules, not findings.
func countRules(found []textrules.Finding) string {
	seen := map[string]bool{}
	for i := range found {
		seen[found[i].Rule] = true
	}
	if len(seen) == 1 {
		return "1 hard rule"
	}
	return fmt.Sprintf("%d hard rules", len(seen))
}

func findingLines(found []textrules.Finding) []string {
	out := make([]string, 0, len(found))
	for i := range found {
		f := &found[i]
		out = append(out, fmt.Sprintf("  · %s, rule %s: %s — %s",
			placeOf(f), f.Rule, detailOf(f), f.Message))
	}
	return out
}

func placeOf(f *textrules.Finding) string {
	if f.Line > 0 {
		return fmt.Sprintf("line %d", f.Line)
	}
	return f.Scope
}

// detailOf — what the check saw: a count against its bound, or the text it matched.
func detailOf(f *textrules.Finding) string {
	if f.Measured == nil {
		return fmt.Sprintf("found %q", f.Found)
	}
	return fmt.Sprintf("%d %s%s", *f.Measured, countedAs(f), boundOf(f))
}

func countedAs(f *textrules.Finding) string {
	if f.Unit == "" {
		return "found"
	}
	return fmt.Sprintf("%s in one %s", f.Unit, f.Per)
}

func boundOf(f *textrules.Finding) string {
	if f.Max != nil && *f.Measured > *f.Max {
		return fmt.Sprintf(", max %d", *f.Max)
	}
	if f.Min != nil {
		return fmt.Sprintf(", min %d", *f.Min)
	}
	return ""
}
