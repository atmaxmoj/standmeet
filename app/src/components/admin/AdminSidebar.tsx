// AdminSidebar —— admin left nav. design source: admin.js Sidebar +
// NAV_GROUPS (27-62). mono 11.5px nav-link + "── group" headers + accent
// badge with a live count. border-left accent marks active.
//
// Each section's name is written once in `lib/admin/nav` — the sidebar's label and the big
// heading behind the door read from the same source (F-N-3).

import { useId, useRef, useState, type ReactElement, type RefObject } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import {
  ADVANCED_SUBS, NAV_GROUPS, groupOf, navMessageKey, groupMessageKey, subMessageKey,
  type AdminSlug, type AdvancedSubID, type NavGroup, type SectionDef,
} from '@/lib/admin/nav';
import { sidebarBadgeFor } from '@/lib/admin/sidebar-badge-for';
import { useDrawerModality, useNarrow } from '@/lib/admin/use-drawer-modality';
import { useAdminSession } from '@/lib/admin/use-admin-session';
import { useAppVersion } from '@/lib/app-version';
import { deployView, useSystemInfo } from '@/lib/admin/use-system-info';

export interface SidebarBadges {
  raw?: number;
  requests?: number;
  listings?: number;
}

type Props = {
  active: AdminSlug;
  badges?: SidebarBadges;
  // open / onClose —— only meaningful below `lg` (where the sidebar is a drawer). On desktop
  // the sidebar is always present, and neither prop is used.
  open: boolean;
  onClose: () => void;
};

// On narrow screens this column **leaves the document flow** (`max-lg:fixed`). Hiding it with
// translate alone isn't enough: it's still a `w-[232px] shrink-0` item in the flex row, still
// claiming its width, still leaving content with only 158px — invisible, yet still crowding,
// which is exactly the thing that needs fixing.
// sm-admin-side —— the width of the window grid's columns 1–2 (globals.css). The sidebar is part of
// the page's twelve columns, not a fixed-width strip beside them.
const SHELL = 'sm-admin-side shrink-0 border-r border-(--color-rule) pb-5 flex flex-col overflow-y-auto';
// Stacking uses the `overlay` band from the table in globals.css (the half-screen scrim); the
// drawer sits on its own overlay layer: `overlay-1` is the scrim, `overlay-2` is the panel.
// **Do not** bump it up to the modal / toast bands — a toast fired while the drawer is open
// still has to stay visible (F-C-26 was bitten by exactly this ordering).
//
// `sm-z-overlay-2` carries no `max-lg:`: that's a Tailwind variant and doesn't apply to this
// hand-written CSS class (writing it compiles fine, it just generates nothing). Leaving it
// unscoped has no side effect either — on desktop this column is `static`, and z-index never
// does anything to a static element anyway.
//
// Below lg the drawer is a bottom sheet above the section bar (sm-admin-drawer, grid-shell.css): its
// close and heads sit in the thumb's reach. The sheet reads bottom-up (close at the bottom, the heads
// above it, the open group's list above them, the footer on top), and the DOM is rendered in that
// same order there (inOrder, useNarrow), so Tab follows the eye. It used to be flex-col-reverse, which
// reversed only the picture: Tab ran top-down from the close (MWG css-layout).
// The slide is in that CSS too, under prefers-reduced-motion: no-preference (MWG motion).
const DRAWER = 'sm-z-overlay-2 sm-admin-drawer max-lg:bg-(--color-paper) max-lg:shadow-xl';

// inOrder —— the parts in desktop order (top-down), or reversed for the bottom-up phone sheet.
function inOrder(parts: ReactElement[], narrow: boolean): ReactElement[] {
  return narrow ? [...parts].reverse() : parts;
}
// When closed, the CSS uses `visibility: hidden` rather than `aria-hidden`: a closed drawer should
// also be closed to screen readers and Tab — but `aria-hidden` is an attribute with no breakpoint
// variant, so setting it would also hide **the sidebar that's permanently present on desktop**.
// `visibility` covers both the a11y tree and tab order, and it is scoped to the drawer's breakpoint.
const OPEN: Record<string, string> = { true: 'is-open', false: '' };

export function AdminSidebar({ active, badges, open, onClose }: Props) {
  const t = useTranslations('adminShell.topBar');
  const wrapRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDrawerModality(open, onClose, wrapRef, closeRef);
  const narrow = useNarrow();
  return (
    // `contents`: the wrapper adds no box, so the nav stays a flex item of the shell's row. It only
    // marks "the drawer and its scrim" — everything outside it goes inert while the drawer is open.
    <div ref={wrapRef} className="contents">
      {open ? <Scrim onClose={onClose} /> : null}
      <nav
        id="admin-sidebar"
        data-testid="admin-sidebar"
        // Named, so it is told apart from the open group's own nav inside it. Below lg, while open,
        // useDrawerModality also makes it role="dialog" aria-modal="true" (MWG navigation-drawer).
        aria-label={t('navOpen')}
        // Clicking any item in the drawer closes it — handled here via bubbling, so it doesn't
        // need to be threaded through every item.
        //
        // Attached here rather than to "close on route change": the latter doesn't fire when
        // **re-clicking the currently active section** (`active` doesn't change), so the
        // drawer would stay open covering the content right after the person just acted to go
        // look at it. On desktop the drawer is never open, so this does nothing.
        onClick={onClose}
        className={navCls(open)}
      >
        {inOrder([
          <DrawerClose key="close" buttonRef={closeRef} />,
          <Groups key={active} active={active} badges={badges} narrow={narrow} />,
          <SidebarFooter key="footer" />,
        ], narrow)}
      </nav>
    </div>
  );
}

function navCls(open: boolean): string {
  return `${SHELL} ${DRAWER} ${OPEN[String(open)]}`;
}

// DrawerClose —— the drawer's own close control, at the bottom of the sheet (last in its DOM),
// nearest the thumb. Opening the drawer focuses it, which also scrolls a tall sheet to its end. The
// section toggle is in the inert page while the drawer is open. Desktop has no drawer: hidden.
function DrawerClose({ buttonRef }: { buttonRef: RefObject<HTMLButtonElement | null> }) {
  const t = useTranslations('adminShell.sidebar');
  const tb = useTranslations('adminShell.topBar');
  return (
    <button
      ref={buttonRef} type="button" aria-label={t('closeNav')}
      className="lg:hidden sm-hit sm-admin-side-pad self-start inline-flex items-center mt-2 mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
    >
      {tb('navClose')}
    </button>
  );
}

// Scrim —— the layer behind the drawer. It doubles as the **tap-outside-to-close** action:
// there's nowhere else to tap on a phone.
function Scrim({ onClose }: { onClose?: () => void }) {
  const t = useTranslations('adminShell.sidebar');
  return (
    <button
      type="button"
      aria-label={t('closeNav')}
      onClick={onClose}
      className="sm-hit lg:hidden fixed inset-x-0 bottom-0 top-14 sm-z-overlay-1 bg-(--color-ink)/25"
    />
  );
}

// Groups —— six homes and the job-search extension. Every group shows one line: its name. The group
// the owner is in opens and lists its sections, so the column holds seven lines plus one group's
// sections instead of all thirty-seven at one weight.
//
// A head with several sections only OPENS its group; it does not go anywhere. It used to lead to the
// group's first section, so "settings → account" was two navigations in a row, and on a slow server
// the first one finished last: the owner landed back on "the AI" with "account" lit (three specs
// caught it, 2026-11-25). The owner opens a group to choose; the choice is the one navigation.
// An opened group holds only until the next page: the caller keys this list by the page, so any
// navigation starts it fresh on the group of the page the owner is on. (Remembering "opened on page
// X" instead let an old choice come back when the owner returned to X — admin-corpus-count-scale.)
//
// Position stability: the heads are one fixed list, so every head keeps its slot on every page. The
// open group's sections render in one block BELOW all the heads (labelled with the group's name),
// not between heads — opening a group never pushes the heads under it down.
function Groups({ active, badges, narrow }: { active: AdminSlug; badges?: SidebarBadges; narrow: boolean }) {
  const here = groupOf(active).id;
  const [picked, setPicked] = useState<string | null>(null);
  const open = picked ?? here;
  const openGroup = NAV_GROUPS.find((g) => g.id === open)!;
  return (
    <div className="flex flex-col py-4">
      {inOrder([
        <div key="heads" className="flex flex-col gap-1">
          {NAV_GROUPS.map((g) => (
            <GroupHead
              key={g.id} group={g} active={active} here={g.id === here} open={g.id === open} badges={badges}
              onOpen={() => setPicked(g.id)}
            />
          ))}
        </div>,
        <GroupBody key="body" group={openGroup} active={active} badges={badges} />,
      ], narrow)}
    </div>
  );
}

type GroupProps = {
  group: NavGroup; active: AdminSlug; here: boolean; open: boolean; badges?: SidebarBadges; onOpen: () => void;
};

function GroupHead(props: GroupProps) {
  const Head = GROUP_HEAD_KIND[String(props.group.items.length > 1)]!;
  return <Head {...props} />;
}

function GroupLabel({ group, open, badges }: GroupProps) {
  const nav = useTranslations('adminNav');
  return (
    <>
      <span className="flex-1" data-testid={`admin-nav-group-${group.id}`}>{nav(groupMessageKey(group.id))}</span>
      <Badge count={groupBadge(group, open, badges)} />
    </>
  );
}

// A group of one section (today) has no item under it: its head IS the link to that page and carries
// the "you are here" mark itself.
function GroupLinkHead(props: GroupProps) {
  const first = props.group.items[0]!;
  return (
    <Link
      href={`/admin/${first.slug}`} className={GROUP_HEAD[String(props.open)]}
      aria-current={props.here ? 'page' : undefined}
    >
      <GroupLabel {...props} />
    </Link>
  );
}

// A group of several sections: a button that chooses which group the panel below shows. It is not
// an accordion head (MWG accordion wants the body right after its head; the heads here never move),
// so it carries aria-current="true" when chosen, not aria-expanded. The click does not bubble, so in
// the phone drawer the drawer stays up for the owner to pick a section.
function GroupButtonHead(props: GroupProps) {
  return (
    <button
      type="button" className={`${GROUP_HEAD[String(props.open)]} w-full text-left`}
      aria-current={CHOSEN[String(props.open)]}
      onClick={(e) => { e.stopPropagation(); props.onOpen(); }}
    >
      <GroupLabel {...props} />
    </button>
  );
}

const CHOSEN: Record<string, 'true' | undefined> = { true: 'true', false: undefined };

const GROUP_HEAD_KIND: Record<string, (p: GroupProps) => ReactElement> = {
  true: GroupButtonHead, false: GroupLinkHead,
};

// The advanced disclosure's own click must not close the phone drawer either.
const stay = (e: { stopPropagation: () => void }) => e.stopPropagation();

// The open group's mark is an inset shadow, not a border: a border would push the words 2px off
// column 1. The mark follows the group the owner opened (the panel below shows it), not the group
// of the page they are on: a click on a head moves it at once. Where they are is the underlined
// section in the panel and the page's own heading.
const GROUP_HEAD_BASE = 'sm-hit sm-admin-side-pad flex items-center gap-2 py-2 mono text-small tracking-[0.04em] transition-colors';
const GROUP_HEAD: Record<string, string> = {
  true: `${GROUP_HEAD_BASE} text-(--color-ink) bg-(--color-surface) shadow-[inset_2px_0_0_0_var(--color-accent)]`,
  false: `${GROUP_HEAD_BASE} text-(--color-muted) hover:text-(--color-ink) hover:bg-(--color-surface)/50`,
};

// groupBadge —— a closed group still says something inside it is waiting: the sum of its sections'
// counts. An open group shows the counts on the sections themselves, so its head carries none.
function groupBadge(group: NavGroup, open: boolean, badges?: SidebarBadges): number | null {
  const n = group.items.reduce((sum, s) => sum + (sidebarBadgeFor(s.slug, badges) ?? 0), 0);
  return n > 0 && !open ? n : null;
}

// GroupBody —— the sections of the open group, in a block under all the heads, named by the group so
// the owner can read which group they belong to. A group of one section (today) has nothing to list.
function GroupBody({ group, active, badges }: { group: NavGroup; active: AdminSlug; badges?: SidebarBadges }) {
  return group.items.length > 1
    ? <GroupItems group={group} active={active} badges={badges} />
    : null;
}

function GroupItems({ group, active, badges }: { group: NavGroup; active: AdminSlug; badges?: SidebarBadges }) {
  const t = useTranslations('adminShell.sidebar');
  const nav = useTranslations('adminNav');
  const labelId = useId();
  const plain = group.items.filter((s) => !s.advanced);
  const advanced = group.items.filter((s) => s.advanced);
  // The chosen group's panel is its own nav, named by the group's visible name. In the phone sheet it
  // sits above the heads (bottom-up column), so its rule moves to its lower edge.
  return (
    <nav
      aria-labelledby={labelId}
      className="flex flex-col pb-2 mt-4 pt-4 border-t border-(--color-rule) max-lg:mt-0 max-lg:mb-4 max-lg:pt-0 max-lg:pb-4 max-lg:border-t-0 max-lg:border-b"
    >
      <div id={labelId} className="sm-admin-side-pad pb-1 mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
        {nav(groupMessageKey(group.id))}
      </div>
      <Items items={plain} active={active} badges={badges} />
      <AdvancedItems items={advanced} active={active} badges={badges} label={t('advanced', { n: advanced.length })} />
    </nav>
  );
}

function Items({ items, active, badges }: { items: readonly SectionDef[]; active: AdminSlug; badges?: SidebarBadges }) {
  return items.map((s) => (
    <SidebarItem key={s.slug} section={s} active={s.slug === active} badge={sidebarBadgeFor(s.slug, badges)} />
  ));
}

// AdvancedItems —— a native disclosure: it opens by itself when the owner is on an advanced section
// and stays shut otherwise. A group with no advanced sections renders nothing. Inside, the sections
// with no sub-group come first (settings' "what these are" overview), then each labelled sub-group.
function AdvancedItems({ items, active, badges, label }: {
  items: readonly SectionDef[]; active: AdminSlug; badges?: SidebarBadges; label: string;
}) {
  return items.length === 0 ? null : (
    <details open={items.some((s) => s.slug === active)} data-testid="admin-nav-advanced">
      <summary onClick={stay} className="sm-hit sm-admin-side-sub flex items-center py-1 mono text-meta tracking-[0.04em] text-(--color-faint) cursor-pointer hover:text-(--color-ink)">
        <span className="sm-g-more">{label}</span>
      </summary>
      <Items items={items.filter((s) => s.sub === undefined)} active={active} badges={badges} />
      {ADVANCED_SUBS.map((sub) => (
        <SubGroup key={sub} sub={sub} items={items.filter((s) => s.sub === sub)} active={active} badges={badges} />
      ))}
    </details>
  );
}

// SubGroup —— one labelled kind inside the disclosure. A group whose sections carry no sub (corpus)
// renders none.
function SubGroup({ sub, items, active, badges }: {
  sub: AdvancedSubID; items: readonly SectionDef[]; active: AdminSlug; badges?: SidebarBadges;
}) {
  const nav = useTranslations('adminNav');
  const labelId = useId();
  return items.length === 0 ? null : (
    // 20px above the sub-head, 4px below: it reads with its own items, not the item above it.
    <div role="group" aria-labelledby={labelId} className="pt-5">
      <div id={labelId} className="sm-admin-side-sub pb-1 mono text-meta tracking-[0.04em] text-(--color-faint)">
        {nav(subMessageKey(sub))}
      </div>
      <Items items={items} active={active} badges={badges} />
    </div>
  );
}

function SidebarItem({ section, active, badge }: { section: SectionDef; active: boolean; badge: number | null }) {
  const nav = useTranslations('adminNav');
  return (
    <Link
      href={`/admin/${section.slug}`}
      className={`sm-hit ${navLinkCls(active)}`}
      aria-current={active ? 'page' : undefined}
    >
      <span data-testid={`admin-nav-${section.slug}`} className="flex-1">{nav(navMessageKey(section.slug))}</span>
      <Badge count={badge} testId={section.badgeTestId} />
    </Link>
  );
}

function navLinkCls(active: boolean): string {
  const base = 'sm-admin-side-sub flex items-center gap-2 py-1 mono text-small tracking-[0.02em] cursor-pointer transition-colors';
  return active
    ? `${base} text-(--color-ink) underline decoration-(--color-accent) underline-offset-4`
    : `${base} text-(--color-muted) hover:text-(--color-ink)`;
}

function Badge({ count, testId }: { count: number | null; testId?: string }) {
  return count !== null ? (
    <span
      data-testid={testId}
      className="ml-auto mono text-meta text-(--color-muted) tabular-nums"
    >
      {count}
    </span>
  ) : null;
}

// SidebarFooter —— these two lines are visible to the owner on every admin page, so both must
// be about **this specific** machine. The previous version was `instance · standmeet` (an i18n
// constant — every instance said the same thing, so it said nothing) plus `uptime · —` (the
// dash was a JSX literal), while /admin/system was showing the real uptime at the same moment —
// the value was there all along, just never wired in. Now both places read the same
// system-info store, so they can no longer disagree (UX-27).
function SidebarFooter() {
  const t = useTranslations('adminShell.sidebar');
  const { info } = useSystemInfo();
  const session = useAdminSession();
  const handle = session.kind === 'ready' ? session.session.handle : '';
  return (
    <div className="mt-auto sm-admin-side-pad pt-4 border-t border-(--color-rule) max-lg:pt-3 max-lg:pb-3 max-lg:border-t-0 max-lg:border-b mono text-meta text-(--color-faint)">
      <div>
        {t('instanceLabel')}{' '}
        <span className="text-(--color-muted)" data-testid="sidebar-instance">{handle}</span>
      </div>
      <div>
        {t('uptimeLabel')}{' '}
        <span className="text-(--color-muted)" data-testid="sidebar-uptime">{deployView(info).uptime}</span>
      </div>
      <NarrowFooterExtras />
    </div>
  );
}

// NarrowFooterExtras —— the items that don't fit the top bar on narrow screens (version, who's
// signed in, link to the public page) land here. This section already tells "what instance is
// this"; version and identity are two lines of the same story. At `lg` and above they move back
// to the top bar, and this block collapses so desktop doesn't repeat them.
function NarrowFooterExtras() {
  const t = useTranslations('adminShell.topBar');
  const buildTag = useAppVersion();
  const session = useAdminSession();
  const email = session.kind === 'ready' ? session.session.email : '';
  return (
    <div className="lg:hidden mt-2 pt-2 border-t border-(--color-rule) flex flex-col gap-1">
      <div>
        {t('versionLabel')}{' '}
        <span className="text-(--color-muted)" data-testid="sidebar-build-tag">{buildTag}</span>
      </div>
      <div className="truncate text-(--color-muted)">{email}</div>
      <Link href="/" className="sm-hit inline-flex items-center self-start uppercase tracking-[0.14em] hover:text-(--color-ink) transition-colors">
        <span className="sm-g-next">{t('viewPublic')}</span>
      </Link>
    </div>
  );
}
