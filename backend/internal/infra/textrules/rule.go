// Package textrules checks a text against rules that are data (docs/design/
// writing-guides-and-rules.md). It is a pure function: the same rules and the same text give the
// same findings. It imports no domain, so any surface that stores text can call it.
package textrules

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// Levels: a hard rule refuses the write, a soft rule lets it through and reports.
const (
	LevelHard = "hard"
	LevelSoft = "soft"
)

// Kinds of rule.
const (
	KindForbid  = "forbid"
	KindRequire = "require"
	KindLimit   = "limit"
	KindBuiltin = "builtin"
)

// Scopes: which part of an entry a rule reads.
const (
	ScopeTitle   = "title"
	ScopeBody    = "body"
	ScopeExcerpt = "excerpt"
)

// Limits on one rule (design section 4.4).
const (
	MaxPhrases    = 500
	MaxPatternLen = 500
	MaxMessageLen = 300
	maxPerRule    = 20 // findings one rule reports for one text
	maxFoundLen   = 80
)

// Rule —— one rule of the owner. Spec holds the parameters of its kind.
type Rule struct {
	ID       string   `json:"id"`
	Kind     string   `json:"kind"`
	Scope    string   `json:"scope"`
	Lang     string   `json:"lang,omitempty"`
	Level    string   `json:"level"`
	Message  string   `json:"message"`
	Surfaces []string `json:"surfaces"`
	Spec     Spec     `json:"spec"`
	Enabled  bool     `json:"enabled"`
}

// Spec —— the parameters. Which fields a kind reads is in check.go.
type Spec struct {
	Min           *int     `json:"min,omitempty"`
	Max           *int     `json:"max,omitempty"`
	Pattern       string   `json:"pattern,omitempty"`
	Unit          string   `json:"unit,omitempty"`
	Per           string   `json:"per,omitempty"`
	Check         string   `json:"check,omitempty"`
	Style         string   `json:"style,omitempty"`
	Phrases       []string `json:"phrases,omitempty"`
	CaseSensitive bool     `json:"case_sensitive,omitempty"`
}

// Finding —— one place where a text breaks a rule. Line is a line of the text as the client sent
// it; 0 means the finding is about the scope as a whole (a title, a missing phrase).
type Finding struct {
	Measured *int   `json:"measured,omitempty"`
	Min      *int   `json:"min,omitempty"`
	Max      *int   `json:"max,omitempty"`
	Rule     string `json:"rule"`
	Level    string `json:"level"`
	Scope    string `json:"scope"`
	Found    string `json:"found"`
	Message  string `json:"message"`
	Unit     string `json:"unit,omitempty"`
	Per      string `json:"per,omitempty"`
	// Path —— the file a finding is in, when one check reads many files (a vault import).
	Path string `json:"path,omitempty"`
	Line int    `json:"line"`
}

// ErrInvalid —— the rule cannot be stored; the wrapped text says which field and why.
var ErrInvalid = errors.New("invalid rule")

var idRE = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

func invalid(why string) error {
	return fmt.Errorf("%w: %s", ErrInvalid, why)
}

// Normalize —— fills the defaults a caller may omit: scope body, per document, require once.
func (r *Rule) Normalize() {
	if r.Scope == "" {
		r.Scope = ScopeBody
	}
	r.Spec.normalize(r.Kind)
}

func (s *Spec) normalize(kind string) {
	if kind == KindLimit && s.Per == "" {
		s.Per = PerDocument
	}
	if kind == KindRequire && s.Min == nil {
		s.Min = new(1)
	}
}

// Validate —— whether a normalized rule can be stored. The pattern is compiled here, so a rule
// that is stored always runs.
func (r *Rule) Validate() error {
	for _, check := range []func(*Rule) error{validHead, validText, validSpec} {
		if err := check(r); err != nil {
			return err
		}
	}
	return nil
}

func validHead(r *Rule) error {
	if !idRE.MatchString(r.ID) {
		return invalid("id must be lowercase letters, digits and hyphens")
	}
	if len(r.Surfaces) == 0 {
		return invalid("surfaces must name at least one surface")
	}
	if r.Level != LevelHard && r.Level != LevelSoft {
		return invalid("level must be hard or soft")
	}
	return nil
}

func validText(r *Rule) error {
	if !slices.Contains([]string{ScopeTitle, ScopeBody, ScopeExcerpt}, r.Scope) {
		return invalid("scope must be title, body or excerpt")
	}
	msg := strings.TrimSpace(r.Message)
	if msg == "" || len([]rune(msg)) > MaxMessageLen {
		return invalid(fmt.Sprintf(
			"message must say what to do, in %d characters at most", MaxMessageLen))
	}
	return nil
}

func validSpec(r *Rule) error {
	check, ok := specChecks[r.Kind]
	if !ok {
		return invalid("kind must be forbid, require, limit or builtin")
	}
	return check(&r.Spec)
}

var specChecks = map[string]func(*Spec) error{
	KindForbid:  validMatcher,
	KindRequire: validMatcher,
	KindLimit:   validLimit,
	KindBuiltin: validBuiltin,
}

func validMatcher(s *Spec) error {
	if err := validMatcherSize(s); err != nil {
		return err
	}
	if slices.ContainsFunc(s.Phrases, isBlank) {
		return invalid("a phrase is empty")
	}
	if _, err := newMatcher(s); err != nil {
		return invalid("pattern: " + err.Error())
	}
	return nil
}

func validMatcherSize(s *Spec) error {
	if len(s.Phrases) == 0 && s.Pattern == "" {
		return invalid("spec needs phrases or a pattern")
	}
	if len(s.Phrases) > MaxPhrases || len(s.Pattern) > MaxPatternLen {
		return invalid(fmt.Sprintf(
			"spec takes %d phrases and a pattern of %d characters at most",
			MaxPhrases, MaxPatternLen))
	}
	return nil
}

func isBlank(s string) bool { return strings.TrimSpace(s) == "" }

func validLimit(s *Spec) error {
	u, ok := units[s.Unit]
	if !ok {
		return invalid(fmt.Sprintf("unit %q is not a unit this instance counts", s.Unit))
	}
	if !slices.Contains([]string{PerDocument, PerParagraph, PerSentence}, s.Per) {
		return invalid("per must be document, paragraph or sentence")
	}
	return validLimitBounds(s, u)
}

func validLimitBounds(s *Spec, u unit) error {
	if s.Min == nil && s.Max == nil {
		return invalid("a limit needs min or max")
	}
	if u.element && s.Per != PerDocument {
		return invalid(fmt.Sprintf("unit %q is counted for the document only", s.Unit))
	}
	return nil
}

func validBuiltin(s *Spec) error {
	if _, ok := builtins[s.Check]; !ok {
		return invalid(fmt.Sprintf("check %q is not a check this instance has", s.Check))
	}
	if _, ok := citeStyles[s.Style]; s.Check == checkCitations && !ok {
		return invalid("check citations needs style chicago-notes, apa or mla")
	}
	return nil
}
