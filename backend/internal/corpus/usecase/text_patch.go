// text_patch.go — a text as parts: its languages, the sections of each, and the lines of one
// section. A client that cannot send a whole long text in one call reads the outline, reads one
// section, and sends a patch (text_patch_ops.go); the instance merges it.
//
// The model is the body's lines, each kept as stored (i18n.Lines). A language's text is the pane
// lines of that language without their prefixes; "" is the text outside every pane. An edit
// replaces a run of lines of one pane and leaves every other line as it was.

package usecase

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/atmaxmoj/standmeet/internal/corpus/i18n"
)

// textVersionLen — the length of a version: 12 hex characters of the hash, as a short git id.
const textVersionLen = 12

// lineBreak — what separates the lines of a body.
const lineBreak = "\n"

// TextVersion — the version of an entry's text: a short hash of its title, excerpt and body. It
// is derived, never stored: the same text has the same version and any change gives another.
func TextVersion(title, excerpt, body string) string {
	sum := sha256.Sum256([]byte(title + "\x00" + excerpt + "\x00" + body))
	return hex.EncodeToString(sum[:])[:textVersionLen]
}

// ErrTextPatch — a patch that cannot be applied; the wrapped text says which operation and why.
var ErrTextPatch = errors.New("patch not applied")

func patchErr(why string) error {
	return fmt.Errorf("%w: %s", ErrTextPatch, why)
}

var (
	headingLineRE = regexp.MustCompile(`^(#{1,6})\s+(.*?)\s*$`)
	fenceLineRE   = regexp.MustCompile("^\\s*(```|~~~)")
)

// textDoc — a body as lines.
type textDoc struct {
	lines []i18n.Line
}

func parseTextDoc(body string) *textDoc { return &textDoc{lines: i18n.Lines(body)} }

// String — the body.
func (d *textDoc) String() string {
	raw := make([]string, 0, len(d.lines))
	for i := range d.lines {
		raw = append(raw, d.lines[i].Raw)
	}
	return strings.Join(raw, lineBreak)
}

// langs — the languages of the text, in order of first appearance; a text with no pane has the
// one language "".
func (d *textDoc) langs() []string {
	out := []string{}
	for i := range d.lines {
		l := &d.lines[i]
		if l.Kind == i18n.LineMarker && !slices.Contains(out, l.Lang) {
			out = append(out, l.Lang)
		}
	}
	if len(out) == 0 {
		return []string{""}
	}
	return out
}

// isText — whether line i is text of this language.
func (d *textDoc) isText(i int, lang string) bool {
	l := &d.lines[i]
	if lang == "" {
		return l.Kind == i18n.LineNeutral
	}
	return l.Kind == i18n.LinePane && l.Lang == lang
}

// span — a run of lines [from, to) that is the text of one pane (or one run of neutral text).
type span struct {
	from, to int
}

// spans — the runs of text of one language, in order.
func (d *textDoc) spans(lang string) []span {
	out := []span{}
	for i := 0; i < len(d.lines); i++ {
		if !d.isText(i, lang) {
			continue
		}
		end := d.runEnd(i, lang)
		out = append(out, span{from: i, to: end})
		i = end
	}
	return out
}

// runEnd — the line after the run of this language's text that starts at i.
func (d *textDoc) runEnd(i int, lang string) int {
	for i < len(d.lines) && d.isText(i, lang) {
		i++
	}
	return i
}

// text — the lines [from, to) without their pane prefixes.
func (d *textDoc) text(from, to int) string {
	parts := make([]string, 0, to-from)
	for i := from; i < to; i++ {
		parts = append(parts, d.lines[i].Text)
	}
	return strings.Join(parts, lineBreak)
}

// heading — a heading line of a text: where it is, its level, its words.
type heading struct {
	text  string
	line  int
	level int
	span  span
}

// headings — the headings of one language's text. A line inside a code fence is not a heading.
func (d *textDoc) headings(lang string) []heading {
	spans := d.spans(lang)
	out := make([]heading, 0, len(spans))
	for _, sp := range spans {
		out = append(out, d.spanHeadings(sp)...)
	}
	return out
}

// spanHeadings — the headings of one run of text.
func (d *textDoc) spanHeadings(sp span) []heading {
	out := []heading{}
	inFence := false
	for i := sp.from; i < sp.to; i++ {
		line := d.lines[i].Text
		if fenceLineRE.MatchString(line) {
			inFence = !inFence
			continue
		}
		if inFence {
			continue
		}
		if m := headingLineRE.FindStringSubmatch(line); m != nil {
			out = append(out, heading{text: m[2], line: i, level: len(m[1]), span: sp})
		}
	}
	return out
}

// section — the lines of one section: from its heading to the next heading of the same or a
// higher level, inside its pane. end is after its last line that is not blank; next is where the
// following content starts.
type sectionSpan struct {
	heading heading
	end     int
	next    int
}

// sectionOf — the extent of the section that heading h opens, among the headings of its language.
func (d *textDoc) sectionOf(h heading, all []heading) sectionSpan {
	next := nextSection(h, all)
	end := next
	for end > h.line+1 && strings.TrimSpace(d.lines[end-1].Text) == "" {
		end--
	}
	return sectionSpan{heading: h, end: end, next: next}
}

// nextSection — the line where the section of h stops: the first later heading in its run of
// text whose level is the same or higher, or the end of the run.
func nextSection(h heading, all []heading) int {
	for i := range all {
		o := &all[i]
		if o.line > h.line && o.line < h.span.to && o.level <= h.level {
			return o.line
		}
	}
	return h.span.to
}

// findSection — the section with this heading in this language. occurrence picks one when the
// heading is there more than once (1 = the first); 0 means "the only one".
func (d *textDoc) findSection(lang, title string, occurrence int) (sectionSpan, error) {
	all := d.headings(lang)
	matches := make([]heading, 0, 1)
	for i := range all {
		if all[i].text == title {
			matches = append(matches, all[i])
		}
	}
	pick, err := pickSection(matches, occurrence, lang, title, all)
	if err != nil {
		return sectionSpan{}, err
	}
	return d.sectionOf(pick, all), nil
}

func pickSection(
	matches []heading, occurrence int, lang, title string, all []heading,
) (heading, error) {
	where := langName(lang)
	if len(matches) == 0 {
		return heading{}, patchErr(fmt.Sprintf(
			"there is no section %q in %s. sections: %s", title, where, headingNames(all)))
	}
	if occurrence == 0 && len(matches) > 1 {
		return heading{}, patchErr(fmt.Sprintf(
			"%d sections have the heading %q in %s. set occurrence", len(matches), title, where))
	}
	index := max(occurrence, 1) - 1
	if index >= len(matches) {
		return heading{}, patchErr(fmt.Sprintf(
			"the heading %q is there %d times in %s", title, len(matches), where))
	}
	return matches[index], nil
}

func langName(lang string) string {
	if lang == "" {
		return "the text outside the panes"
	}
	return "the " + lang + " pane"
}

func headingNames(all []heading) string {
	names := make([]string, 0, len(all))
	for i := range all {
		names = append(names, fmt.Sprintf("%q", all[i].text))
	}
	if len(names) == 0 {
		return "none"
	}
	return strings.Join(names, ", ")
}

// SectionInfo — one section in an outline.
type SectionInfo struct {
	Heading string `json:"heading"`
	Level   int    `json:"level"`
	Bytes   int    `json:"bytes"`
}

// LangOutline — the sections of one language's text.
type LangOutline struct {
	Lang     string        `json:"lang"`
	Sections []SectionInfo `json:"sections"`
	Bytes    int           `json:"bytes"`
}

// TextOutline — the languages of a body and the sections of each; no text.
func TextOutline(body string) []LangOutline {
	d := parseTextDoc(body)
	langs := d.langs()
	out := make([]LangOutline, 0, len(langs))
	for _, lang := range langs {
		out = append(out, d.outlineOf(lang))
	}
	return out
}

func (d *textDoc) outlineOf(lang string) LangOutline {
	all := d.headings(lang)
	lo := LangOutline{Lang: lang, Sections: make([]SectionInfo, 0, len(all))}
	for _, sp := range d.spans(lang) {
		lo.Bytes += len(d.text(sp.from, sp.to))
	}
	for i := range all {
		sec := d.sectionOf(all[i], all)
		lo.Sections = append(lo.Sections, SectionInfo{
			Heading: all[i].text, Level: all[i].level, Bytes: len(d.text(all[i].line, sec.end)),
		})
	}
	return lo
}

// TextSection — the text of one section, without pane prefixes.
func TextSection(body, lang, title string, occurrence int) (string, error) {
	d := parseTextDoc(body)
	if err := d.needLang(lang); err != nil {
		return "", err
	}
	sec, err := d.findSection(lang, title, occurrence)
	if err != nil {
		return "", err
	}
	return d.text(sec.heading.line, sec.end), nil
}

// needLang — a language an operation names must be a language of the text. A text with panes has
// no language "": an edit there must name its pane, so that a client that forgot the language
// does not put text outside the panes, where every language shows it.
func (d *textDoc) needLang(lang string) error {
	langs := d.langs()
	if slices.Contains(langs, lang) {
		return nil
	}
	if lang == "" {
		return patchErr("this text has panes. name one with lang: " + strings.Join(langs, ", "))
	}
	return patchErr("this text has no " + langName(lang))
}
