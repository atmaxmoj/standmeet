// count.go —— how each unit is counted, and how a text is cut into paragraphs and sentences.
// One definition for each unit (design section 4.3): a numeric rule that does not say how it
// counts gives a text that both passes and fails.

package textrules

import (
	"regexp"
	"strings"
	"unicode"
)

// What a limit counts over.
const (
	PerDocument  = "document"
	PerParagraph = "paragraph"
	PerSentence  = "sentence"
)

// unit —— one countable thing. A text unit counts over the masked text (code and quotes are not
// the owner's words). An element unit counts Markdown elements over the unmasked text, for the
// document only.
type unit struct {
	count   func(string) int
	element bool
}

var (
	headingRE  = regexp.MustCompile(`(?m)^#{1,6}\s`)
	imageRE    = regexp.MustCompile(`!\[[^\]]*\]\([^)]*\)`)
	mdLinkRE   = regexp.MustCompile(`\[[^\]]+\]\([^)]*\)`)
	wikiLinkRE = regexp.MustCompile(`\[\[([^\]]+)\]\]`)
	fenceOpen  = regexp.MustCompile("(?m)^\\s*(?:```|~~~)(\\S*)")
)

var units = map[string]unit{
	"chars":       {count: countChars},
	"han":         {count: countHan},
	"words":       {count: countWords},
	"lines":       {count: countLines, element: true},
	"headings":    {count: countOf(headingRE), element: true},
	"images":      {count: countOf(imageRE), element: true},
	"links":       {count: countLinks, element: true},
	"code_blocks": {count: countFences(""), element: true},
	"diagrams":    {count: countFences("mermaid"), element: true},
}

// countChars —— Unicode code points; white space is not counted, punctuation is.
func countChars(s string) int {
	n := 0
	for _, r := range s {
		if !unicode.IsSpace(r) {
			n++
		}
	}
	return n
}

// countHan —— code points of the script Han. Punctuation, Latin letters and digits are not Han.
func countHan(s string) int {
	n := 0
	for _, r := range s {
		if unicode.Is(unicode.Han, r) {
			n++
		}
	}
	return n
}

// countWords —— runs of non-space characters that hold a letter or a digit that is not Han.
func countWords(s string) int {
	n := 0
	for f := range strings.FieldsSeq(s) {
		if strings.IndexFunc(f, isWordRune) >= 0 {
			n++
		}
	}
	return n
}

func isWordRune(r rune) bool {
	return (unicode.IsLetter(r) || unicode.IsDigit(r)) && !unicode.Is(unicode.Han, r)
}

func countLines(s string) int {
	n := 0
	for l := range strings.SplitSeq(s, "\n") {
		if strings.TrimSpace(l) != "" {
			n++
		}
	}
	return n
}

func countOf(re *regexp.Regexp) func(string) int {
	return func(s string) int { return len(re.FindAllStringIndex(s, -1)) }
}

// countLinks —— `[[wiki links]]` and `[text](target)` links; an image is not a link.
func countLinks(s string) int {
	return len(wikiLinkRE.FindAllStringIndex(s, -1)) +
		len(mdLinkRE.FindAllStringIndex(s, -1)) - len(imageRE.FindAllStringIndex(s, -1))
}

// countFences —— code fences, or only those of one language. A fence has an opening and a closing
// line, so every second marker opens one.
func countFences(lang string) func(string) int {
	return func(s string) int {
		n := 0
		for i, m := range fenceOpen.FindAllStringSubmatch(s, -1) {
			if i%2 == 0 && (lang == "" || m[1] == lang) {
				n++
			}
		}
		return n
	}
}

// segment —— a piece of text and the line it starts on.
type segment struct {
	text string
	line int
}

// paragraphs —— blocks between blank lines. A heading and a table are not paragraphs.
func paragraphs(lines []string) []segment {
	var out []segment
	start := -1
	closeAt := func(end int) {
		if start >= 0 {
			out = appendProse(out, lines[start:end], start+1)
			start = -1
		}
	}
	for i, l := range lines {
		if strings.TrimSpace(l) == "" {
			closeAt(i)
			continue
		}
		if start < 0 {
			start = i
		}
	}
	closeAt(len(lines))
	return out
}

func appendProse(out []segment, block []string, line int) []segment {
	first := strings.TrimSpace(block[0])
	if strings.HasPrefix(first, "#") || strings.HasPrefix(first, "|") {
		return out
	}
	return append(out, segment{text: strings.Join(block, "\n"), line: line})
}

// sentences —— a sentence ends at 。！？!? or at a period before white space or the end of its
// paragraph.
func sentences(lines []string) []segment {
	out := make([]segment, 0, len(lines))
	for _, p := range paragraphs(lines) {
		out = append(out, splitSentences(p)...)
	}
	return out
}

func splitSentences(p segment) []segment {
	out := make([]segment, 0, 1)
	runes := []rune(p.text)
	start := 0
	for i := range runes {
		if !endsSentence(runes, i) {
			continue
		}
		out = appendSentence(out, p, runes, start, i+1)
		start = i + 1
	}
	return appendSentence(out, p, runes, start, len(runes))
}

func appendSentence(out []segment, p segment, runes []rune, from, to int) []segment {
	text := string(runes[from:to])
	if strings.TrimSpace(text) == "" {
		return out
	}
	lead := len(text) - len(strings.TrimLeft(text, " \t\n"))
	line := p.line + strings.Count(string(runes[:from])+text[:lead], "\n")
	return append(out, segment{text: strings.TrimSpace(text), line: line})
}

func endsSentence(runes []rune, i int) bool {
	if strings.ContainsRune("。！？!?", runes[i]) {
		return true
	}
	return runes[i] == '.' && (i+1 == len(runes) || unicode.IsSpace(runes[i+1]))
}
