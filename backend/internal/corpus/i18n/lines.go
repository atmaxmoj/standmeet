// lines.go —— a body line by line, with each line's place in the pane structure.
//
// Parse gives the panes as text and drops the layout around them, which is right for rendering.
// An edit of one part needs the opposite: every line kept as it is stored, and for each line
// whether it is text (and of which language) or part of a block's frame. Lines answers that with
// the same grammar as Parse (the same openers, the same block end, the same fences), so a line
// Parse puts in the zh pane is a zh line here.

package i18n

import "strings"

// LineKind —— what a line is in the pane structure.
type LineKind int

const (
	// LineNeutral —— text outside every multilingual block: shown under every language.
	LineNeutral LineKind = iota
	// LinePane —— text inside a pane.
	LinePane
	// LineMarker —— the `[!lang] code` line that opens a pane.
	LineMarker
	// LineFrame —— the rest of a block that is no pane's text: the `[!i18n]` opener, a button
	// row, a line before the first pane.
	LineFrame
)

// Line —— one line of a body. Text is the line without its pane prefix; outside a pane it is the
// line itself. Lang is the pane's language for a pane line and for its marker.
type Line struct {
	Raw  string
	Text string
	Lang string
	Kind LineKind
}

// PanePrefix —— what a pane line starts with, and what a blank pane line is.
const (
	PanePrefix    = "> > "
	PaneBlankLine = ">"
)

// PaneLine —— a line of text as it is stored inside a pane of this language.
func PaneLine(lang, text string) Line {
	raw := PanePrefix + text
	if text == "" {
		raw = PaneBlankLine
	}
	return Line{Raw: raw, Text: text, Lang: lang, Kind: LinePane}
}

// Lines —— every line of the body, in order. Joining the Raw fields with "\n" gives the body
// back (with its newlines normalized).
func Lines(body string) []Line {
	raw := strings.Split(normalizeNewlines(body), "\n")
	out := make([]Line, 0, len(raw))
	for i := 0; i < len(raw); i++ {
		end, block := blockSpan(raw, i)
		if !block {
			out = append(out, neutralLines(raw[i:end+1])...)
			i = end
			continue
		}
		out = append(out, blockLines(raw[i:end])...)
		i = end - 1
	}
	return out
}

// blockSpan —— what starts at line i. A fence: its last line, and false. A multilingual block:
// the line after it, and true. Anything else: i itself, and false.
func blockSpan(lines []string, i int) (int, bool) {
	if skip, ok := fenceSpan(lines, i); ok {
		return skip, false
	}
	if !isI18nOpener(lines[i]) {
		return i, false
	}
	return blockEnd(lines, i), true
}

func neutralLines(raw []string) []Line {
	out := make([]Line, 0, len(raw))
	for _, l := range raw {
		out = append(out, Line{Raw: l, Text: l, Kind: LineNeutral})
	}
	return out
}

// blockLines —— the lines of one `[!i18n]` block: its opener, then markers, pane text and frame.
func blockLines(raw []string) []Line {
	out := make([]Line, 0, len(raw))
	out = append(out, Line{Raw: raw[0], Kind: LineFrame})
	lang := ""
	for _, l := range raw[1:] {
		line := blockLine(l, lang)
		lang = line.Lang
		out = append(out, line)
	}
	return out
}

// blockLine —— one line inside a block, given the language of the pane that is open ("" = none
// yet). The returned line's Lang is the language open after it.
func blockLine(raw, open string) Line {
	inner := strings.TrimPrefix(strings.TrimPrefix(raw, ">"), " ")
	if code, ok := langOpener(inner); ok {
		return Line{Raw: raw, Lang: code, Kind: LineMarker}
	}
	if open == "" {
		return Line{Raw: raw, Kind: LineFrame}
	}
	text := strings.TrimPrefix(strings.TrimPrefix(inner, ">"), " ")
	return Line{Raw: raw, Text: text, Lang: open, Kind: LinePane}
}
