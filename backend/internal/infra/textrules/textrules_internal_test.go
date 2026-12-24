package textrules

import (
	"errors"
	"strings"
	"testing"
)

const (
	surface   = "wiki"
	sixHan    = 6
	lineThree = 3
	lineSix   = 6
	lineEight = 8
)

func rule(kind string, spec *Spec) Rule {
	r := Rule{
		ID: "r", Kind: kind, Surfaces: []string{surface}, Level: LevelHard,
		Message: "fix it", Enabled: true, Spec: *spec,
	}
	r.Normalize()
	return r
}

func findingsOf(t *testing.T, r *Rule, doc *Doc) []Finding {
	t.Helper()
	if err := r.Validate(); err != nil {
		t.Fatalf("rule does not validate: %v", err)
	}
	return Check([]Rule{*r}, surface, doc).Findings
}

func founds(fs []Finding) []string {
	out := make([]string, 0, len(fs))
	for i := range fs {
		out = append(out, fs[i].Found)
	}
	return out
}

func TestUnitsCountAsTheDesignStates(t *testing.T) {
	t.Parallel()
	const text = "汉字 two words，。 x1"
	const md = "# A\n\n![i](a.png) [l](b) [[W]]\n\n```mermaid\ng\n```\n\n```go\nx\n```\n"
	cases := []struct {
		unit, text string
		want       int
	}{
		{"chars", text, len([]rune("汉字twowords，。x1"))},
		{"han", text, len([]rune("汉字"))},
		{"words", text, len(strings.Fields("two words，。 x1"))},
		{"headings", md, 1},
		{"images", md, 1},
		{"diagrams", md, 1},
		{"links", md, len([]string{"[l](b)", "[[W]]"})},
		{"code_blocks", md, len([]string{"mermaid", "go"})},
		{"lines", md, strings.Count(md, "\n") - strings.Count(md, "\n\n")},
	}
	for _, c := range cases {
		if got := units[c.unit].count(c.text); got != c.want {
			t.Errorf("%s = %d, want %d", c.unit, got, c.want)
		}
	}
}

func TestForbidReportsTheLineAndSkipsQuotesAndCode(t *testing.T) {
	t.Parallel()
	r := rule(KindForbid, &Spec{Phrases: []string{"In Conclusion"}})
	body := "one\n\n> in conclusion, quoted\n`in conclusion` inline\n" +
		"```\nin conclusion\n```\nso in conclusion."
	got := findingsOf(t, &r, &Doc{Body: body})
	if len(got) != 1 || got[0].Line != lineEight || got[0].Found != "in conclusion" {
		t.Fatalf("findings = %+v, want one at line %d", got, lineEight)
	}
}

func TestALanguageRuleReadsItsPaneOnly(t *testing.T) {
	t.Parallel()
	r := rule(KindForbid, &Spec{Phrases: []string{"总而言之"}})
	r.Lang = "zh"
	body := "> [!i18n]\n> > [!lang] en\n> > 总而言之 in the en pane\n>\n" +
		"> > [!lang] zh\n> > 总而言之，结束。\n"
	got := findingsOf(t, &r, &Doc{Body: body})
	if len(got) != 1 || got[0].Line != lineSix {
		t.Fatalf("findings = %+v, want one at line %d", got, lineSix)
	}
}

func TestSentenceLimitCountsHanNotPunctuation(t *testing.T) {
	t.Parallel()
	r := rule(KindLimit, &Spec{Unit: "han", Per: PerSentence, Max: new(sixHan - 1)})
	body := "短句。\n\n" + strings.Repeat("字", sixHan) + "，，，。又一句。"
	got := findingsOf(t, &r, &Doc{Body: body})
	if len(got) != 1 || *got[0].Measured != sixHan || got[0].Line != lineThree {
		t.Fatalf("findings = %+v, want one sentence of %d han at line 3", got, sixHan)
	}
}

func TestRequireReportsTheCount(t *testing.T) {
	t.Parallel()
	need := rule(KindRequire, &Spec{Pattern: `!\[`})
	got := findingsOf(t, &need, &Doc{Body: "no image"})
	if len(got) != 1 || *got[0].Measured != 0 {
		t.Fatalf("require: %+v", got)
	}
}

func TestATitleRuleReadsTheTitleOnly(t *testing.T) {
	t.Parallel()
	title := rule(KindForbid, &Spec{Pattern: `\p{Han}+`})
	title.Scope = ScopeTitle
	got := findingsOf(t, &title, &Doc{Title: "常识 notes", Body: "正文不读"})
	if len(got) != 1 || got[0].Line != 0 || got[0].Found != "常识" {
		t.Fatalf("title: %+v", got)
	}
}

func TestLinksResolveByTitle(t *testing.T) {
	t.Parallel()
	links := rule(KindBuiltin, &Spec{Check: "links_resolve"})
	doc := Doc{
		Body:   "[[Known Note|shown]] and [[missing-slug]]",
		Titles: map[string]bool{"known note": true},
	}
	if got := founds(findingsOf(t, &links, &doc)); strings.Join(got, "|") != "missing-slug" {
		t.Fatalf("links: %q", got)
	}
}

func TestHeadingOrder(t *testing.T) {
	t.Parallel()
	order := rule(KindBuiltin, &Spec{Check: "heading_order"})
	got := findingsOf(t, &order, &Doc{Body: "# A\n\n### C\n\n## B\n"})
	if len(got) != 1 || got[0].Line != lineThree {
		t.Fatalf("heading order: %+v", got)
	}
}

func TestCitationStyles(t *testing.T) {
	t.Parallel()
	const notes = "A claim.[^1] Another.[^2]\n\n" +
		"[^1]: Jane Doe, *A Book* (Oxford, 2019), 12.\n[^3]: Unused note.\n"
	const authorDate = "A claim (Doe, 2019). Another (Roe 2020, p. 4).\n\n" +
		"## References\n\nDoe, J. (2019).\n"
	const authorPage = "A claim (Doe 12). Another (Roe and Lee 40-42).\n"
	cases := []struct {
		style, body string
		want        []string
	}{
		{StyleChicagoNotes, notes, []string{"[^2] has no note", "[^3] is not used in the text"}},
		{StyleChicagoNotes, authorDate, []string{"(Doe, 2019)", "(Roe 2020, p. 4)"}},
		{StyleAPA, authorDate, []string{"(Roe 2020, p. 4)"}},
		{StyleAPA, "A claim (Doe, 2019).", []string{`no "References" heading`}},
		{StyleMLA, authorPage, []string{`no "Works Cited" heading`}},
		{StyleMLA, authorPage + "\n## Works Cited\n", []string{}},
		{StyleMLA, authorDate, []string{"(Doe, 2019)", "(Roe 2020, p. 4)"}},
	}
	for _, c := range cases {
		r := rule(KindBuiltin, &Spec{Check: checkCitations, Style: c.style})
		got := founds(findingsOf(t, &r, &Doc{Body: c.body}))
		if strings.Join(got, "|") != strings.Join(c.want, "|") {
			t.Errorf("%s on %q:\n got %q\nwant %q", c.style, c.body, got, c.want)
		}
	}
}

func TestValidateRefusesWhatCannotRun(t *testing.T) {
	t.Parallel()
	bad := []Rule{
		rule(KindForbid, &Spec{Pattern: "([a-z"}),
		rule(KindForbid, &Spec{}),
		rule(KindLimit, &Spec{Unit: "furlongs", Max: new(1)}),
		rule(KindLimit, &Spec{Unit: "headings", Per: PerSentence, Max: new(1)}),
		rule(KindBuiltin, &Spec{Check: "nope"}),
		rule(KindBuiltin, &Spec{Check: checkCitations, Style: "harvard"}),
	}
	for i := range bad {
		if err := bad[i].Validate(); !errors.Is(err, ErrInvalid) {
			t.Errorf("rule %d validated: %v", i, err)
		}
	}
}

func TestCheckedCountsRulesOfTheSurfaceAndSkipsDisabled(t *testing.T) {
	t.Parallel()
	on := rule(KindForbid, &Spec{Phrases: []string{"x"}})
	off := on
	off.Enabled = false
	other := on
	other.Surfaces = []string{"output"}
	res := Check([]Rule{on, off, other}, surface, &Doc{Body: "clean"})
	if res.Checked != 1 || res.HasHard() {
		t.Fatalf("result = %+v", res)
	}
}
