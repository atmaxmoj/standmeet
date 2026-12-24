// view.go —— the text a rule reads. Every view keeps the line count of the text the client sent,
// so a finding's line is a line the client can find.

package textrules

import (
	"regexp"
	"strings"
)

var (
	langMarkRE  = regexp.MustCompile(`^\s*>\s*>\s*\[!lang\]\s*([A-Za-z-]+)`)
	panePrefix  = regexp.MustCompile(`^\s*>\s?>\s?`)
	regionOpen  = regexp.MustCompile(`^\s*>\s*\[!i18n\]`)
	fenceRE     = regexp.MustCompile("^\\s*(```|~~~)")
	inlineCode  = regexp.MustCompile("`[^`\n]*`")
	urlRE       = regexp.MustCompile(`https?://\S+`)
	quoteLineRE = regexp.MustCompile(`^\s*>`)
)

// paneLine —— one line of a body: its text with the pane prefix removed, and the language of the
// pane it is in ("" outside every pane).
type paneLine struct {
	text string
	lang string
}

// paneLines —— the body line by line, with the multilingual pane syntax (`> > ` prefixes, the
// `[!lang]` and `[!i18n]` markers) removed. A marker line becomes an empty line.
func paneLines(body string) []paneLine {
	raw := strings.Split(body, "\n")
	out := make([]paneLine, len(raw))
	lang := ""
	for i, line := range raw {
		out[i], lang = onePaneLine(line, lang)
	}
	return out
}

func onePaneLine(line, lang string) (paneLine, string) {
	if m := langMarkRE.FindStringSubmatch(line); m != nil {
		return paneLine{lang: m[1]}, m[1]
	}
	if regionOpen.MatchString(line) {
		return paneLine{}, ""
	}
	if lang == "" {
		return paneLine{text: line}, ""
	}
	if !quoteLineRE.MatchString(line) {
		return paneLine{text: line}, "" // the region ended
	}
	return paneLine{text: panePrefix.ReplaceAllString(line, ""), lang: lang}, lang
}

// bodyView —— the lines a rule with this language reads. An empty language reads every line. On
// a body with no panes a language reads every line too (design section 4.1).
func bodyView(body, lang string) []string {
	lines := paneLines(body)
	keepAll := lang == "" || !hasPanes(lines)
	out := make([]string, len(lines))
	for i := range lines {
		if keepAll || lines[i].lang == lang {
			out[i] = lines[i].text
		}
	}
	return out
}

func hasPanes(lines []paneLine) bool {
	for i := range lines {
		if lines[i].lang != "" {
			return true
		}
	}
	return false
}

// masked —— the lines with code fences, inline code, URLs and block quotes blanked. A rule about
// the owner's words does not read code or another person's words.
func masked(lines []string) []string {
	out := maskedCode(lines)
	for i, line := range out {
		if quoteLineRE.MatchString(line) {
			out[i] = ""
			continue
		}
		out[i] = urlRE.ReplaceAllString(line, " ")
	}
	return out
}

// maskedCode —— the lines with code fences and inline code blanked; quotes and URLs stay.
func maskedCode(lines []string) []string {
	out := make([]string, len(lines))
	inFence := false
	for i, line := range lines {
		switch {
		case fenceRE.MatchString(line):
			inFence = !inFence
		case inFence:
		default:
			out[i] = inlineCode.ReplaceAllString(line, " ")
		}
	}
	return out
}

// lineOf —— the 1-based line of a byte offset in a text.
func lineOf(text string, offset int) int {
	return strings.Count(text[:offset], "\n") + 1
}

func clip(s string) string {
	r := []rune(s)
	if len(r) <= maxFoundLen {
		return s
	}
	return string(r[:maxFoundLen])
}
