// AdminShell —— admin SPA chrome: TopBar + sidebar + main.
// session gating: useAdminSession auto-redirects to /login when unauthed.
//
// #34: mounted on app/admin/layout.tsx, so navigating between sections does **not** remount
// (Next layout persists) — sidebar scroll + state survive, no more resetting to top on every
// click. active highlight is derived from usePathname (layout has no access to the page's
// active prop).

'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { ADMIN_SLUGS, type AdminSlug } from '@/lib/admin/nav';
import { TopBar } from '@/components/admin/chrome/TopBar';

import { useAdminSession } from '@/lib/admin/use-admin-session';
import { useSidebarBadges } from '@/lib/admin/use-sidebar-badges';
import { Announcer } from '@/lib/ui/announce';
import { bindFocusClear } from '@/lib/ui/focus-clear';
import { useDocumentTitle } from '@/lib/use-document-title';

type Props = {
  children: ReactNode;
};

const FULL_BLEED_ROUTES = ['/admin/edit-resume', '/admin/edit-master'];

export function AdminShell({ children }: Props) {
  const session = useAdminSession();
  const pathname = usePathname();
  const active = adminActiveSlug(pathname);
  // A section names the tab in the click's own commit, so the route announcer speaks it. An editor
  // route (an alias of its section) keeps its own title from its metadata.
  const tNav = useTranslations('adminNav');
  useDocumentTitle(tNav(`section.${active}`), firstAdminSegment(pathname) === active);
  // The résumé editors (a draft's composer and a master's editor) are full-bleed: their own
  // full-height Puck canvas butts straight against the sidebar with no content padding, so the shell
  // drops its gutters for those routes only. A new full-bleed editor route belongs in this list, or
  // its page grows past the screen (the master editor did, 2026-09-29).
  const bleed = FULL_BLEED_ROUTES.some((r) => (pathname ?? '').includes(r));
  return session.kind === 'ready'
    ? <AdminLayout active={active} bleed={bleed} handle={session.session.handle} email={session.session.email}>{children}</AdminLayout>
    : <Loading state={session.kind} />;
}

// adminActiveSlug —— /admin/<slug>/… -> slug; unknown/missing -> dashboard. no-if via find + ??.
//
// Which slugs are valid is decided by the **sidebar itself** (`ADMIN_SLUGS` is derived from
// `NAV_GROUPS`). This used to copy a second list, and that copy was missing `subjectivity` —
// the sidebar could render that section, but the path mapping didn't recognize it, so that
// page highlighted dashboard instead (F-N-1). One fact, one source.
// SECTION_ROUTE_ALIASES —— routes that live under a section but aren't the section's own slug.
// The microsite editor is /admin/edit/<slug> (opened from the microsites list), so it belongs to
// the `microsites` nav item — without this it fell through to the dashboard highlight (the owner
// on the editor saw dashboard lit, F-N-1's sibling: a real route the nav mapping didn't recognize).
// The résumé editors belong to drafts: they are opened from there and go back there.
const SECTION_ROUTE_ALIASES: Record<string, AdminSlug> = {
  edit: 'microsites', 'edit-resume': 'drafts', 'edit-master': 'drafts',
};

function adminActiveSlug(pathname: string | null): AdminSlug {
  const seg = firstAdminSegment(pathname);
  const canonical = SECTION_ROUTE_ALIASES[seg] ?? seg;
  return ADMIN_SLUGS.find((s) => s === canonical) ?? 'dashboard';
}

// The segment after `admin`, wherever `admin` sits: under a locale prefix the path is
// /zh/admin/raw, and reading only a leading /admin made every such page count as the dashboard.
function firstAdminSegment(pathname: string | null): string {
  const parts = (pathname ?? '').split('/');
  return parts[parts.indexOf('admin') + 1] ?? '';
}

// AdminLayout —— top bar + sidebar + main content.
//
// On narrow screens the sidebar is a **drawer**, not that fixed 232px column. The reason is
// measured: on a 390px screen the sidebar still took 232, leaving only 158px for content —
// titles got clipped to "dashboar", stat cards fit one or two characters per line, `483`
// overflowed its card. And through all of this **there was zero horizontal overflow**
// (`scrollWidth === clientWidth`), so every existing assertion stayed green: elements didn't
// exceed the viewport, they were just squashed ([[text-assertion-cannot-see-layout]]).
// All 26 sections had this because the shell was broken, not any one page.
//
// Nothing moves a single pixel at `lg` and above — the feature suite runs at desktop size,
// where the sidebar stays a static column.
function AdminLayout({
  active, bleed, handle, email, children,
}: {
  active: AdminSlug; bleed: boolean; handle: string; email: string; children: ReactNode;
}) {
  const t = useTranslations('adminShell.topBar');
  const badges = useSidebarBadges();
  const [navOpen, setNavOpen] = useState(false);
  const closeNav = useCallback(() => setNavOpen(false), []);
  const toggleNav = useCallback(() => setNavOpen((v) => !v), []);
  // A focused control never sits under the toasts, the sticky save line or the section bar.
  useEffect(() => bindFocusClear(), []);
  return (
    <div className="sm-admin h-screen flex flex-col overflow-hidden">
      {/* MWG accessibility (skip links): the first Tab stop jumps past the top bar and the sidebar. */}
      <a href="#admin-content" className="sm-skip-link sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase">{t('skipToContent')}</a>
      <TopBar handle={handle} email={email} navOpen={navOpen} onToggleNav={toggleNav} />
      <div className="flex-1 flex min-h-0">
        <AdminSidebar active={active} badges={badges} open={navOpen} onClose={closeNav} />
        {/* min-w-0: flex children default to min-width:auto — a wide table in the content
            would stretch the whole column instead of scrolling on its own. */}
        {/* The content is columns 3–12 of the window's grid (the sidebar is 1–2). A section is one
            block across all of them unless it lays its own blocks on the grid (the dashboard does).
            Full-bleed editors drop the grid so the canvas reaches the sidebar. */}
        <main id="admin-content" tabIndex={-1} className={`flex-1 min-w-0 overflow-y-auto focus:outline-none ${bleed ? '' : 'sm-admin-main py-6 lg:py-8'}`}>
          <div className={bleed ? '' : 'sm-admin-grid'}>{children}</div>
        </main>
      </div>
      <Announcer />
    </div>
  );
}

// Loading —— the three non-ready states each say their own thing. **`unreachable` is not
// `unauthed`** (F-N-2): sending the owner to the login page when the backend is down just makes
// them re-enter a password that was never the problem. This spells out what happened, and why
// signing in again won't help right now.
function Loading({ state }: { state: 'loading' | 'unauthed' | 'unreachable' }) {
  const t = useTranslations('adminShell.shellState');
  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <p className="mono text-(--color-muted)">{t(state)}</p>
    </main>
  );
}
