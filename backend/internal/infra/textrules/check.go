// check.go —— the check itself: rules and a document in, findings out.

package textrules

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// Doc —— the text of one entry. Titles holds the lower-cased titles a `[[link]]` may resolve to;
// only the links_resolve check reads it.
type Doc struct {
	Titles  map[string]bool
	Title   string
	Body    string
	Excerpt string
}

// Result —— what a check found. Checked counts the rules that applied to the surface, so a
// caller can tell "no rule read this text" from "every rule passed".
type Result struct {
	Findings []Finding
	Checked  int
}

// HasHard —— whether a finding refuses the write.
func (r *Result) HasHard() bool {
	for i := range r.Findings {
		if r.Findings[i].Level == LevelHard {
			return true
		}
	}
	return false
}

// Check —— every enabled rule of this surface, run on the document. A rule that cannot run (a
// stored pattern that no longer compiles) is skipped: Validate keeps that from being stored.
func Check(rules []Rule, surface string, doc *Doc) Result {
	res := Result{Findings: []Finding{}}
	for i := range rules {
		r := &rules[i]
		if !r.Enabled || !slices.Contains(r.Surfaces, surface) {
			continue
		}
		res.Checked++
		res.Findings = append(res.Findings, runRule(r, doc)...)
	}
	return res
}

// view —— what one rule reads: the masked lines for a rule about words, the unmasked lines for a
// rule about Markdown elements.
type view struct {
	doc    *Doc
	masked []string
	plain  []string
}

func viewOf(r *Rule, doc *Doc) view {
	switch r.Scope {
	case ScopeBody:
		plain := bodyView(doc.Body, r.Lang)
		return view{doc: doc, plain: plain, masked: masked(plain)}
	case ScopeExcerpt:
		return oneLineView(doc, doc.Excerpt)
	default:
		return oneLineView(doc, doc.Title)
	}
}

// oneLineView —— a title or an excerpt: one line, with no code or quotes to blank.
func oneLineView(doc *Doc, line string) view {
	return view{doc: doc, plain: []string{line}, masked: []string{line}}
}

var runners = map[string]func(*Rule, *view) []Finding{
	KindForbid:  runForbid,
	KindRequire: runRequire,
	KindLimit:   runLimit,
	KindBuiltin: runBuiltin,
}

func runRule(r *Rule, doc *Doc) []Finding {
	run, ok := runners[r.Kind]
	if !ok {
		return []Finding{}
	}
	v := viewOf(r, doc)
	found := run(r, &v)
	if len(found) > maxPerRule {
		found = found[:maxPerRule]
	}
	return found
}

// finding —— a finding of this rule at a line. A scope of one line (title, excerpt) has no line.
func (r *Rule) finding(line int, found string) Finding {
	if r.Scope != ScopeBody {
		line = 0
	}
	return Finding{
		Rule: r.ID, Level: r.Level, Scope: r.Scope, Line: line,
		Found: clip(found), Message: r.Message,
	}
}

// matcher —— the phrases and the pattern of a forbid or require rule.
type matcher struct {
	re      *regexp.Regexp
	phrases []string
	fold    bool
}

func newMatcher(s *Spec) (matcher, error) {
	m := matcher{phrases: s.Phrases, fold: !s.CaseSensitive}
	if s.Pattern == "" {
		return m, nil
	}
	src := s.Pattern
	if m.fold {
		src = "(?i)" + src
	}
	re, err := regexp.Compile(src)
	if err != nil {
		return m, fmt.Errorf("compile: %w", err)
	}
	m.re = re
	return m, nil
}

// hit —— one match: where it starts in the text and what matched.
type hit struct {
	text string
	at   int
}

func (m *matcher) hits(text string) []hit {
	var out []hit
	hay := text
	if m.fold {
		hay = strings.ToLower(text)
	}
	for _, p := range m.phrases {
		out = append(out, phraseHits(text, hay, m.needle(p))...)
	}
	if m.re != nil {
		for _, loc := range m.re.FindAllStringIndex(text, -1) {
			out = append(out, hit{at: loc[0], text: text[loc[0]:loc[1]]})
		}
	}
	return out
}

func (m *matcher) needle(p string) string {
	if m.fold {
		return strings.ToLower(p)
	}
	return p
}

// phraseHits —— every place the needle is in the haystack. Lower-casing can change a string's
// byte length for a few scripts; then the match is reported from the folded text.
func phraseHits(text, hay, needle string) []hit {
	var out []hit
	src := text
	if len(hay) != len(text) {
		src = hay
	}
	for from := 0; ; {
		i := strings.Index(hay[from:], needle)
		if i < 0 {
			return out
		}
		at := from + i
		out = append(out, hit{at: at, text: src[at : at+len(needle)]})
		from = at + len(needle)
	}
}

func runForbid(r *Rule, v *view) []Finding {
	m, err := newMatcher(&r.Spec)
	if err != nil {
		return []Finding{}
	}
	text := strings.Join(v.masked, "\n")
	var out []Finding
	for _, h := range m.hits(text) {
		out = append(out, r.finding(lineOf(text, h.at), h.text))
	}
	return out
}

func runRequire(r *Rule, v *view) []Finding {
	m, err := newMatcher(&r.Spec)
	if err != nil || r.Spec.Min == nil {
		return []Finding{}
	}
	n := len(m.hits(strings.Join(v.masked, "\n")))
	if n >= *r.Spec.Min {
		return []Finding{}
	}
	f := r.finding(0, "")
	f.Measured, f.Min = &n, r.Spec.Min
	return []Finding{f}
}

func runLimit(r *Rule, v *view) []Finding {
	u, ok := units[r.Spec.Unit]
	if !ok {
		return []Finding{}
	}
	var out []Finding
	for _, seg := range limitSegments(r, v, u) {
		n := u.count(seg.text)
		if within(n, &r.Spec) {
			continue
		}
		f := r.finding(seg.line, seg.text)
		if seg.line == 0 {
			f.Found = "" // the whole scope: there is no one place to quote
		}
		f.Measured, f.Min, f.Max = &n, r.Spec.Min, r.Spec.Max
		f.Unit, f.Per = r.Spec.Unit, r.Spec.Per
		out = append(out, f)
	}
	return out
}

func limitSegments(r *Rule, v *view, u unit) []segment {
	if u.element {
		return []segment{{text: strings.Join(v.plain, "\n")}}
	}
	switch r.Spec.Per {
	case PerParagraph:
		return paragraphs(v.masked)
	case PerSentence:
		return sentences(v.masked)
	}
	return []segment{{text: strings.Join(v.masked, "\n")}}
}

func within(n int, s *Spec) bool {
	if s.Min != nil && n < *s.Min {
		return false
	}
	return s.Max == nil || n <= *s.Max
}

// checkCitations —— the builtin that needs a style in its spec.
const checkCitations = "citations"

var builtins = map[string]func(*Rule, *view) []Finding{
	"links_resolve":    linksResolve,
	"heading_order":    headingOrder,
	"footnotes_paired": footnotesPaired,
	checkCitations:     citationStyle,
}

func runBuiltin(r *Rule, v *view) []Finding {
	run, ok := builtins[r.Spec.Check]
	if !ok {
		return []Finding{}
	}
	return run(r, v)
}

// linksResolve —— each `[[X]]` must be the title of an entry. `[[X|shown]]` and `[[X#part]]`
// resolve by X.
func linksResolve(r *Rule, v *view) []Finding {
	text := strings.Join(v.masked, "\n")
	var out []Finding
	for _, loc := range wikiLinkRE.FindAllStringSubmatchIndex(text, -1) {
		target := linkTarget(text[loc[2]:loc[3]])
		if !v.doc.Titles[strings.ToLower(target)] {
			out = append(out, r.finding(lineOf(text, loc[0]), target))
		}
	}
	return out
}

func linkTarget(inner string) string {
	if i := strings.IndexAny(inner, "|#"); i >= 0 {
		inner = inner[:i]
	}
	return strings.TrimSpace(inner)
}

// headingOrder —— a heading is at most one level deeper than the heading before it.
func headingOrder(r *Rule, v *view) []Finding {
	var out []Finding
	prev := 0
	for i, line := range v.masked {
		level := headingLevel(line)
		if level == 0 {
			continue
		}
		if prev > 0 && level > prev+1 {
			out = append(out, r.finding(i+1, strings.TrimSpace(line)))
		}
		prev = level
	}
	return out
}

// maxHeadingLevel —— Markdown has six heading levels; seven `#` is text.
const maxHeadingLevel = 6

func headingLevel(line string) int {
	trimmed := strings.TrimLeft(line, "#")
	level := len(line) - len(trimmed)
	if level == 0 || level > maxHeadingLevel || !strings.HasPrefix(trimmed, " ") {
		return 0
	}
	return level
}
