package usecase_test

// A release with a new page shell rebuilds the live pages. What must hold while it does: the
// owner's builds go first; a page the new shell cannot build stays as it was and is tried once; a
// page the owner published meanwhile keeps what they published. A release with the same shell
// builds nothing.

import (
	"context"
	"log/slog"
	"testing"
	"time"

	"github.com/atmaxmoj/standmeet/internal/owner/entity"
	"github.com/atmaxmoj/standmeet/internal/owner/usecase"
)

const (
	oldShell  = "shell-1"
	newShell  = "shell-2"
	testLease = time.Minute
)

// livePage —— an owner's page whose live build is in oldShell.
type livePage struct {
	*settleFixture

	page, live string
}

func livePageSetup(t *testing.T) *livePage {
	t.Helper()
	f := settleSetup(t)
	build := f.pendingBuild(t, "upgrader", "press-kit").build
	p := &livePage{settleFixture: f, live: build}
	p.page = p.claim(t, oldShell).PageID
	p.settle(t, build, usecase.BuildBuilt)
	p.publish(t, build)
	return p
}

func (p *livePage) claim(t *testing.T, shell string) entity.MicrositeBuild {
	t.Helper()
	own := usecase.MicrositeRelease{Version: "v1", Shell: shell}
	b, err := usecase.ClaimBuildForBuilder(
		context.Background(), p.builds, own.Version, own, testLease)
	if err != nil {
		t.Fatalf("claim: %v", err)
	}
	return b
}

func (p *livePage) settle(t *testing.T, build, status string) {
	t.Helper()
	rep := usecase.BuildReport{ID: build, Status: status, OutputPath: "out"}
	if err := usecase.SettleBuild(context.Background(), p.deps(p.rec), &rep); err != nil {
		t.Fatalf("settle: %v", err)
	}
}

func (p *livePage) publish(t *testing.T, build string) {
	t.Helper()
	if _, err := p.pages.SetLive(context.Background(), p.page, build); err != nil {
		t.Fatalf("publish: %v", err)
	}
}

// write —— the owner writes a new version of the page: a pending build.
func (p *livePage) write(t *testing.T) string {
	t.Helper()
	b, err := p.builds.Create(context.Background(), p.page, map[string]string{"App.tsx": "draft"})
	if err != nil {
		t.Fatal(err)
	}
	return b.ID
}

func (p *livePage) runRebuild(t *testing.T, shell string) {
	t.Helper()
	err := usecase.RebuildMicrosites(context.Background(), usecase.MicrositeRebuildDeps{
		Builds: p.builds, Log: slog.Default(), Shell: shell,
	})
	if err != nil {
		t.Fatalf("rebuild run: %v", err)
	}
}

func (p *livePage) wantLive(t *testing.T, want string) {
	t.Helper()
	page, err := p.pages.GetByID(context.Background(), p.page)
	if err != nil {
		t.Fatal(err)
	}
	if page.LiveBuildID == nil || *page.LiveBuildID != want {
		t.Fatalf("live build: want %s, got %v", want, page.LiveBuildID)
	}
}

func (p *livePage) wantPending(t *testing.T, want int) {
	t.Helper()
	var n int
	err := p.pool.QueryRow(context.Background(),
		`SELECT count(*) FROM microsite_builds WHERE status = 'pending'`).Scan(&n)
	if err != nil || n != want {
		t.Fatalf("pending builds: want %d, got %d (%v)", want, n, err)
	}
}

// TestRebuildMicrosites_ownerBuildsFirst — the draft was written after the rebuild was queued and
// is still built first; it also stays the page's latest version, where the next edit starts.
func TestRebuildMicrosites_ownerBuildsFirst(t *testing.T) {
	t.Parallel()
	p := livePageSetup(t)
	p.runRebuild(t, newShell)
	draft := p.write(t)
	if got := p.claim(t, newShell).ID; got != draft {
		t.Fatalf("the owner's build must go first, got %s", got)
	}
	rebuild := p.claim(t, newShell).ID
	p.settle(t, rebuild, usecase.BuildBuilt)
	p.wantLive(t, rebuild)
	latest, err := p.builds.GetLatestForPage(context.Background(), p.page)
	if err != nil || latest.ID != draft {
		t.Fatalf("the draft must stay the latest version, got %s (%v)", latest.ID, err)
	}
}

// TestRebuildMicrosites_sameShell — an upgrade that leaves the shell alone builds no page.
func TestRebuildMicrosites_sameShell(t *testing.T) {
	t.Parallel()
	p := livePageSetup(t)
	p.runRebuild(t, oldShell)
	p.wantPending(t, 0)
}

// TestRebuildMicrosites_failureKeepsThePage — tried once per shell, and the page serves on.
func TestRebuildMicrosites_failureKeepsThePage(t *testing.T) {
	t.Parallel()
	p := livePageSetup(t)
	p.runRebuild(t, newShell)
	p.settle(t, p.claim(t, newShell).ID, usecase.BuildFailed)
	p.wantLive(t, p.live)
	p.runRebuild(t, newShell)
	p.wantPending(t, 0)
	p.runRebuild(t, "shell-3")
	p.wantPending(t, 1)
}

// TestRebuildMicrosites_publishedMeanwhile — the owner's newer version is not replaced.
func TestRebuildMicrosites_publishedMeanwhile(t *testing.T) {
	t.Parallel()
	p := livePageSetup(t)
	p.runRebuild(t, newShell)
	rebuild := p.claim(t, newShell).ID
	own := p.write(t)
	p.settle(t, p.claim(t, newShell).ID, usecase.BuildBuilt)
	p.publish(t, own)
	p.settle(t, rebuild, usecase.BuildBuilt)
	p.wantLive(t, own)
}
