// microsite.go —— owner custom React page + sandbox vite build metadata.

package entity

import (
	"errors"
	"time"
)

// Microsite —— owner custom React page.
type Microsite struct {
	CreatedAt           time.Time
	UpdatedAt           time.Time
	LiveBuildID         *string
	StagingBuildID      *string
	PreviousLiveBuildID *string
	// SeoTitle / SeoDescription — per-page SEO injected into the served page's <head>. Nil = none
	// (SEO follows each microsite; see set_seo). The built page keeps its own <title> when unset.
	SeoTitle       *string
	SeoDescription *string
	// SeoImage — the Open Graph / share-card image URL (og:image, twitter:image).
	SeoImage *string
	// Access —— who opens the page. Loaded on list rows only; nil on a row read one at a time, so
	// a receipt that did not load it says nothing rather than a zero value that reads as "closed,
	// no codes".
	Access *MicrositeAccess
	// BundleID —— the ephemeral clock the page lives on; "" = forever.
	BundleID string
	ID       string
	OwnerID  string
	Slug     string
	Title    string
	Status   string // 'active' | 'archived' | 'deleted'
	// AllowBYOAI —— whether this page lets a reader use their own key when
	// no one has presented a grant. **A code overrides this**: the
	// presented grant decides everything (I-4).
	AllowBYOAI bool
	// StoreWritable —— whether visitors may WRITE this page's persistence store (security model C).
	// Default false: a page has zero write attack surface until its owner opens it.
	StoreWritable bool
}

// MicrositeAccess —— a page's access, as the database decides it.
type MicrositeAccess struct {
	// BoundCodes —— which **live** codes unlock this page (the other end of the binding).
	// Code→page is at most one, but page→code has no such limit, so this is an array.
	BoundCodes []string
	// OpenWithoutCode —— may the page be opened without an access code (owner decision
	// 2026-09-28): the owner's choice, else open iff no code was ever bound
	// (microsite_opens_without_code).
	OpenWithoutCode bool
}

// MicrositeBuild —— the state + output path of one sandbox vite build.
// Field order follows govet fieldalignment: time.Time first (internal
// ptr), then pointer, strings, map last.
type MicrositeBuild struct {
	CreatedAt    time.Time
	BuiltAt      *time.Time
	SourceFiles  map[string]string
	ID           string
	PageID       string
	Status       string // 'pending' | 'building' | 'built' | 'failed'
	OutputPath   string
	ErrorMessage string
}

// ErrMicrositeNotFound —— slug / id lookup found no microsite.
var ErrMicrositeNotFound = errors.New("microsite not found")

// ErrMicrositeExpired —— the page was ephemeral and its clock ran out: it waits in the trash,
// and its URL says "expired" (docs/design/job-loop-retention.md).
var ErrMicrositeExpired = errors.New("microsite expired")

// ErrMicrositeNeedsCode —— the page is closed to visitors without a code, and the request
// carries no grant (an owner session, or a visitor session whose code is bound to the page).
var ErrMicrositeNeedsCode = errors.New("microsite needs an access code")

// ErrMicrositeBuildNotFound —— build_id lookup found no build.
var ErrMicrositeBuildNotFound = errors.New("microsite build not found")

// ErrBuilderVersionMismatch —— a builder of another version asked for work. Not a fault: during an
// upgrade the old builder outlives the old backend; it is given nothing.
var ErrBuilderVersionMismatch = errors.New("builder version mismatch")

// ErrMicrositeSlugTaken —— an active page with this slug already exists
// under this owner.
var ErrMicrositeSlugTaken = errors.New("microsite slug already taken")

// ErrMicrositeHomeReserved —— the reserved home slug (served at `/`) cannot be renamed, nor can a
// page be renamed onto it. It is pinned to the site root, not a free /p/<slug> address.
var ErrMicrositeHomeReserved = errors.New("the homepage slug is reserved")
