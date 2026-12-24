// text_patch_ops.go — the operations of a patch, applied in memory: every operation of one call
// applies, or the body is unchanged.

package usecase

import (
	"fmt"
	"strings"

	"github.com/atmaxmoj/standmeet/internal/corpus/i18n"
)

// Patch operations.
const (
	PatchReplaceText    = "replace_text"
	PatchReplaceSection = "replace_section"
	PatchInsertSection  = "insert_section"
	PatchDeleteSection  = "delete_section"
)

// MaxPatchOps — the most operations one patch carries.
const MaxPatchOps = 50

// PatchOp — one change. Which fields an operation reads:
//
//	replace_text     lang, old, new       "old" is in the language's text one time
//	replace_section  lang, heading, body  the whole new section, its heading line included
//	insert_section   lang, after, body    goes after the section "after"; no after = at the end
//	delete_section   lang, heading
//
// occurrence picks one section when a heading is there more than once.
type PatchOp struct {
	Op         string `json:"op"`
	Lang       string `json:"lang"`
	Old        string `json:"old"`
	New        string `json:"new"`
	Heading    string `json:"heading"`
	After      string `json:"after"`
	Body       string `json:"body"`
	Occurrence int    `json:"occurrence"`
}

// PatchChange — what one operation changed: the operation, the language, the section it is in.
type PatchChange struct {
	Op      string `json:"op"`
	Lang    string `json:"lang"`
	Heading string `json:"heading"`
}

// Patched — a body after a patch, and what each operation changed.
type Patched struct {
	Body    string
	Changes []PatchChange
}

// ApplyTextPatch — the body with every operation applied. On an error the caller keeps the body
// it had: nothing here writes.
func ApplyTextPatch(body string, ops []PatchOp) (Patched, error) {
	if len(ops) == 0 || len(ops) > MaxPatchOps {
		return Patched{}, patchErr(fmt.Sprintf("a patch carries 1 to %d operations", MaxPatchOps))
	}
	out := Patched{Body: body, Changes: make([]PatchChange, 0, len(ops))}
	for i := range ops {
		if err := out.apply(&ops[i]); err != nil {
			return Patched{}, fmt.Errorf("operation %d (%s): %w", i+1, ops[i].Op, err)
		}
	}
	return out, nil
}

var patchRunners = map[string]func(*textDoc, *PatchOp) (string, error){
	PatchReplaceText:    replaceText,
	PatchReplaceSection: replaceSection,
	PatchInsertSection:  insertSection,
	PatchDeleteSection:  deleteSection,
}

// apply — one operation on the body so far. Each operation parses the body again, so it sees
// what the operation before it left.
func (p *Patched) apply(op *PatchOp) error {
	run, ok := patchRunners[op.Op]
	if !ok {
		return patchErr(
			"op must be replace_text, replace_section, insert_section or delete_section")
	}
	d := parseTextDoc(p.Body)
	if err := d.needLang(op.Lang); err != nil {
		return err
	}
	in, err := run(d, op)
	if err != nil {
		return err
	}
	p.Body = d.String()
	p.Changes = append(p.Changes, PatchChange{Op: op.Op, Lang: op.Lang, Heading: in})
	return nil
}

// splice — replace the lines [from, to) with these lines of text in this language.
func (d *textDoc) splice(from, to int, lang string, text []string) {
	fresh := make([]i18n.Line, 0, len(text))
	for _, t := range text {
		fresh = append(fresh, textLine(lang, t))
	}
	out := make([]i18n.Line, 0, len(d.lines)-(to-from)+len(fresh))
	out = append(out, d.lines[:from]...)
	out = append(out, fresh...)
	d.lines = append(out, d.lines[to:]...)
}

func textLine(lang, text string) i18n.Line {
	if lang == "" {
		return i18n.Line{Raw: text, Text: text, Kind: i18n.LineNeutral}
	}
	return i18n.PaneLine(lang, text)
}

// bodyLines — the lines of a section a client sent, without blank lines around it.
func bodyLines(body string) []string {
	unix := strings.ReplaceAll(body, "\r\n", lineBreak)
	return strings.Split(strings.Trim(unix, lineBreak), lineBreak)
}

// replaceText — old is in the language's text one time; it becomes new.
func replaceText(d *textDoc, op *PatchOp) (string, error) {
	if op.Old == "" {
		return "", patchErr("old is empty")
	}
	sp, count := d.findText(op.Lang, op.Old)
	if count != 1 {
		return "", patchErr(fmt.Sprintf(
			"old is found %d times in %s; it must be found one time. Send a longer old",
			count, langName(op.Lang)))
	}
	text := d.text(sp.from, sp.to)
	at := strings.Index(text, op.Old)
	first := sp.from + strings.Count(text[:at], lineBreak)
	last := first + strings.Count(op.Old, lineBreak)
	in := d.headingAbove(op.Lang, first)
	run := strings.Replace(d.text(first, last+1), op.Old, op.New, 1)
	d.splice(first, last+1, op.Lang, strings.Split(run, lineBreak))
	return in, nil
}

// findText — how many times old is in the language's text, and the span of the first match.
func (d *textDoc) findText(lang, old string) (span, int) {
	var first span
	total := 0
	for _, sp := range d.spans(lang) {
		n := strings.Count(d.text(sp.from, sp.to), old)
		if n > 0 && total == 0 {
			first = sp
		}
		total += n
	}
	return first, total
}

// headingAbove — the heading of the section a line is in: the last heading at or before it.
func (d *textDoc) headingAbove(lang string, line int) string {
	in := ""
	for _, h := range d.headings(lang) {
		if h.line <= line {
			in = h.text
		}
	}
	return in
}

func replaceSection(d *textDoc, op *PatchOp) (string, error) {
	sec, err := d.findSection(op.Lang, op.Heading, op.Occurrence)
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(op.Body) == "" {
		return "", patchErr("body is empty. To remove a section, use delete_section")
	}
	d.splice(sec.heading.line, sec.end, op.Lang, bodyLines(op.Body))
	return op.Heading, nil
}

func deleteSection(d *textDoc, op *PatchOp) (string, error) {
	sec, err := d.findSection(op.Lang, op.Heading, op.Occurrence)
	if err != nil {
		return "", err
	}
	d.splice(sec.heading.line, sec.next, op.Lang, []string{})
	return op.Heading, nil
}

// insertSection — body goes after the section "after", or at the end of the language's text. A
// blank line separates it from the text on each side.
func insertSection(d *textDoc, op *PatchOp) (string, error) {
	if strings.TrimSpace(op.Body) == "" {
		return "", patchErr("body is empty")
	}
	at, err := d.insertPoint(op)
	if err != nil {
		return "", err
	}
	d.splice(at, at, op.Lang, d.spaced(at, op.Lang, bodyLines(op.Body)))
	return firstHeading(op.Body), nil
}

// spaced — the lines of a new section with a blank line toward the text on each side of line at.
func (d *textDoc) spaced(at int, lang string, lines []string) []string {
	if d.hasTextBefore(at, lang) {
		lines = append([]string{""}, lines...)
	}
	if at < len(d.lines) && d.isText(at, lang) && d.lines[at].Text != "" {
		lines = append(lines, "")
	}
	return lines
}

// insertPoint — the line a new section goes before.
func (d *textDoc) insertPoint(op *PatchOp) (int, error) {
	if op.After != "" {
		sec, err := d.findSection(op.Lang, op.After, op.Occurrence)
		return sec.end, err
	}
	return d.endOf(op.Lang), nil
}

// endOf — the line after the last text of a language: after its last line that is not blank, or
// after its pane marker when the pane is empty.
func (d *textDoc) endOf(lang string) int {
	end := 0
	for i := range d.lines {
		if d.holdsPlace(i, lang) {
			end = i + 1
		}
	}
	return end
}

// holdsPlace — whether line i is this language's pane marker or a line of its text with words.
func (d *textDoc) holdsPlace(i int, lang string) bool {
	l := &d.lines[i]
	if l.Kind == i18n.LineMarker {
		return l.Lang == lang
	}
	return d.isText(i, lang) && strings.TrimSpace(l.Text) != ""
}

// hasTextBefore — whether the line before an insert point is text of this language with words.
func (d *textDoc) hasTextBefore(at int, lang string) bool {
	return at > 0 && d.isText(at-1, lang) && strings.TrimSpace(d.lines[at-1].Text) != ""
}

// firstHeading — the heading a new section opens with; "" when it has none.
func firstHeading(body string) string {
	for line := range strings.SplitSeq(body, lineBreak) {
		if m := headingLineRE.FindStringSubmatch(line); m != nil {
			return m[2]
		}
	}
	return ""
}
