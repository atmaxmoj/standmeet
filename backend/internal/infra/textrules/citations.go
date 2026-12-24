// citations.go —— the builtin checks on how a text cites: `footnotes_paired`, and `citations`
// with a style (docs/design/writing-guides-and-rules.md, section 4.2).
//
// A style check reads the mechanism a text cites by, which is what a machine can decide:
//
//	chicago-notes  a source is a footnote. A parenthetical citation is a finding.
//	apa            a source is "(Author, Year)" and the text ends with a "References" list.
//	mla            a source is "(Author page)" and the text ends with a "Works Cited" list.
//
// It does not read the order of the parts inside one reference (author, title, place, year).
// That part stays guidance: no pattern tells a title from a publisher.

package textrules

import (
	"cmp"
	"regexp"
	"slices"
	"strings"
)

// Citation styles of the `citations` check.
const (
	StyleChicagoNotes = "chicago-notes"
	StyleAPA          = "apa"
	StyleMLA          = "mla"
)

const authorRE = `[A-Z][\p{L}'’-]+(?:\s+(?:et al\.?|and|&)(?:\s+[A-Z][\p{L}'’-]+)?)?`

var (
	// "(Smith 2020)", "(Smith, 2020)", "(Smith et al., 2020, p. 4)".
	authorDateRE = regexp.MustCompile(
		`\(` + authorRE + `(,?)\s+(?:1[5-9]|20)\d{2}[a-z]?(?:,\s*(?:pp?\.\s*)?\d+(?:[-–]\d+)?)?\)`)
	// "(Smith 42)", "(Smith and Lee 42-45)". A four-digit year is authorDateRE's.
	authorPageRE = regexp.MustCompile(`\(` + authorRE + `\s+\d{1,3}(?:[-–]\d+)?\)`)

	noteRefRE  = regexp.MustCompile(`\[\^([^\]\s]+)\]`)
	noteDefRE  = regexp.MustCompile(`^\[\^([^\]\s]+)\]:`)
	listHeadRE = regexp.MustCompile(`(?i)^#{1,6}\s+(references|works cited)\s*$`)
)

// citation —— one parenthetical citation in a text.
type citation struct {
	text  string
	line  int
	comma bool // "(Author, Year)": the comma APA writes
}

func citationsOf(re *regexp.Regexp, text string) []citation {
	matches := re.FindAllStringSubmatchIndex(text, -1)
	out := make([]citation, 0, len(matches))
	for _, m := range matches {
		c := citation{text: text[m[0]:m[1]], line: lineOf(text, m[0])}
		c.comma = len(m) > 3 && m[3] > m[2]
		out = append(out, c)
	}
	return out
}

// citeView —— what a style check reads: the parentheticals of each form, and the list headings.
type citeView struct {
	heads  map[string]bool
	byDate []citation
	byPage []citation
	paired []Finding
}

func citeViewOf(r *Rule, v *view) citeView {
	text := strings.Join(runningText(v.masked), "\n")
	cv := citeView{
		byDate: citationsOf(authorDateRE, text), byPage: citationsOf(authorPageRE, text),
		heads: map[string]bool{}, paired: footnotesPaired(r, v),
	}
	for _, line := range v.plain {
		if m := listHeadRE.FindStringSubmatch(line); m != nil {
			cv.heads[strings.ToLower(m[1])] = true
		}
	}
	return cv
}

// runningText —— the lines without the footnote notes. A note holds a full reference, and
// "(Oxford, 2019)" inside one is a place and a year, not a parenthetical citation.
func runningText(lines []string) []string {
	out := make([]string, len(lines))
	for i, line := range lines {
		if !noteDefRE.MatchString(line) {
			out[i] = line
		}
	}
	return out
}

var citeStyles = map[string]func(*Rule, *citeView) []Finding{
	StyleChicagoNotes: chicagoNotes,
	StyleAPA:          apaStyle,
	StyleMLA:          mlaStyle,
}

// citationStyle —— the `citations` check: the findings of the rule's style.
func citationStyle(r *Rule, v *view) []Finding {
	run, ok := citeStyles[r.Spec.Style]
	if !ok {
		return []Finding{}
	}
	cv := citeViewOf(r, v)
	return run(r, &cv)
}

func each(r *Rule, cs []citation) []Finding {
	out := make([]Finding, 0, len(cs))
	for i := range cs {
		out = append(out, r.finding(cs[i].line, cs[i].text))
	}
	return out
}

// chicagoNotes —— a source is a footnote: every parenthetical citation is a finding, and every
// footnote has both its mark and its note.
func chicagoNotes(r *Rule, cv *citeView) []Finding {
	out := append(each(r, cv.byDate), each(r, cv.byPage)...)
	return append(out, cv.paired...)
}

// apaStyle —— "(Author, Year)" with the comma, and a "References" list when the text cites.
func apaStyle(r *Rule, cv *citeView) []Finding {
	out := each(r, cv.byPage)
	for i := range cv.byDate {
		if !cv.byDate[i].comma {
			out = append(out, r.finding(cv.byDate[i].line, cv.byDate[i].text))
		}
	}
	return append(out, missingList(r, cv.byDate, cv.heads, "References")...)
}

// mlaStyle —— "(Author page)", and a "Works Cited" list when the text cites.
func mlaStyle(r *Rule, cv *citeView) []Finding {
	out := each(r, cv.byDate)
	return append(out, missingList(r, cv.byPage, cv.heads, "Works Cited")...)
}

// missingList —— a text that cites in this style needs the list with this heading.
func missingList(r *Rule, cites []citation, heads map[string]bool, name string) []Finding {
	if len(cites) == 0 || heads[strings.ToLower(name)] {
		return []Finding{}
	}
	return []Finding{r.finding(0, `no "`+name+`" heading`)}
}

// footnotesPaired —— every `[^n]` mark has a `[^n]:` note, and every note has a mark. It reads
// the text with code blanked and quotes kept: a mark inside a quoted passage is still a mark.
func footnotesPaired(r *Rule, v *view) []Finding {
	lines := maskedCode(v.plain)
	marks, notes := map[string]int{}, map[string]int{}
	for i, line := range lines {
		rest := line
		if m := noteDefRE.FindStringSubmatch(line); m != nil {
			notes[m[1]] = i + 1
			rest = line[len(m[0]):]
		}
		for _, m := range noteRefRE.FindAllStringSubmatch(rest, -1) {
			marks[m[1]] = i + 1
		}
	}
	out := unpaired(r, marks, notes, "has no note")
	return append(out, unpaired(r, notes, marks, "is not used in the text")...)
}

// unpaired —— the ids in have that want lacks, in the order of their lines (then by id, so the
// same text always gives the same order).
func unpaired(r *Rule, have, want map[string]int, what string) []Finding {
	ids := make([]string, 0, len(have))
	for id := range have {
		if _, paired := want[id]; !paired {
			ids = append(ids, id)
		}
	}
	slices.SortFunc(ids, func(a, b string) int {
		return cmp.Or(cmp.Compare(have[a], have[b]), cmp.Compare(a, b))
	})
	out := make([]Finding, 0, len(ids))
	for _, id := range ids {
		out = append(out, r.finding(have[id], "[^"+id+"] "+what))
	}
	return out
}
