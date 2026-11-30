// MicrositesSection —— /admin/microsites. React sub-pages the owner creates via
// MCP, plus their status and a "view live ↗" link.
//
// Design source: docs/design/project/admin.js PagesSection: an intro paragraph +
// table (page · template · visibility · updated · actions) + a "templates available"
// 4-cell grid. The template field schema doesn't exist yet — show the available
// templates statically for now so the owner knows which one to use next.
//
// Write operations (create/build/promote) don't live in admin — the owner calls them
// via MCP driver in Claude; admin here only confirms status.

'use client';

import { useTranslations } from 'next-intl';

import Link from 'next/link';

import { HelpTip } from '@/components/admin/HelpTip';
import { LoadRegion } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { DeleteLink } from '@/components/admin/sections/MicrositesDeleteLink';
import { TakeDownLink } from '@/components/admin/sections/MicrositesTakeDownLink';
import { LiveState, WhoCanOpen } from '@/components/admin/sections/microsites/PageStateCells';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import {
  pickMicrositesBodyState,
  useMicrosite,
  useMicrosites,
  type MicrositesBodyState,
  type MicrositesHook,
  type MicrositeSummary,
} from '@/lib/admin/use-microsites';
import { navMessageKey } from '@/lib/admin/nav';

// HOMEPAGE_SLUG — the reserved microsite slug served at `/` (backend usecase.HomepageSlug). The
// list marks this row so the owner can tell which page is their public homepage at a glance.
const HOMEPAGE_SLUG = 'home';

// A run of text actions that ends on a column's right edge at `lg`; the gap spaces them, so no
// action carries its own margin. Each action is a 44px target on touch (sm-hit).
const ACTIONS = 'flex flex-wrap items-center gap-x-3 gap-y-1';
const ACTION = 'sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase';
// A table cell: no side padding (the cell's words start on its column line); the row's hairline
// separates rows.
const CELL = 'py-3 col-span-full';
const ROW = 'col-span-full grid grid-cols-subgrid';
const TH = 'text-left py-2 font-normal col-span-full';

// MicrositesSection — /admin/microsites is JUST the list now (owner: "只是列表，不要在下面有
// 编辑器"). Editing a page happens on its own route, /admin/edit/<slug> (the mini-IDE); the list's
// title and "edit" action link there.
export function MicrositesSection() {
  const t = useTranslations('adminPages.microsites');
  const hook = useMicrosites();
  // The homepage is NOT one of the /p/<slug> pages: it's served at the site root `/` (the owner's
  // domain), read on its own; the table's query leaves it out (scope=pages). It is still the first
  // row of the one table, so the column heads label it too.
  const { row: home } = useMicrosite(HOMEPAGE_SLUG);
  // One root element: the shell makes it a subgrid of the window's columns 3–12, and every block
  // below is a child of it (a fragment would make each block its own root).
  return (
    <div>
      <SectionHeader
        // kicker must match the sidebar's grouping ([[vocabulary-must-not-diverge]]).
        kicker={t('kicker')}
        slug="microsites"
        count={pagesCount(hook.page.total)}
        action={<NewPageButton />}
      />
      <Intro />
      <PagesTable hook={hook} home={home} />
    </div>
  );
}

// pagesCount —— the server's total of /p/ pages, plus the homepage row, which the table always
// shows (the built-in starter page when the owner has not published one): the count must agree with
// the rows the owner sees (it said "0" above a listed homepage).
function pagesCount(total: number | null): string {
  return total === null ? '' : String(total + 1);
}

// PagesTable —— one table: the column heads, the homepage row, then the pages. A first load, a
// failure or an empty list is said under the table (the homepage row stays).
function PagesTable({ hook, home }: { hook: MicrositesHook; home: MicrositeSummary | undefined }) {
  const state = pickMicrositesBodyState(hook, hook.rows);
  const nav = useTranslations('adminNav');
  return (
    <>
      <table className={ROW}>
        <caption className="sr-only">{nav(navMessageKey('microsites'))}</caption>
        <ColumnHead />
        <tbody className="contents"><HomepageRow home={home} /></tbody>
        {state === 'list' ? <PageRows rows={hook.rows} /> : null}
      </table>
      <BodyNote state={state} error={hook.error ?? ''} />
      <LoadMore page={hook.page} testid="microsites-load-more" />
    </>
  );
}

function BodyNote({ state, error }: { state: MicrositesBodyState; error: string }) {
  // Loading and error share one LoadRegion at this position: the role="status" node stays mounted
  // from the first load, so a failure is announced when it replaces the skeleton.
  const map: Record<MicrositesBodyState, React.ReactNode> = {
    loading: <LoadRegion><ListSkeleton count={3} /></LoadRegion>,
    error: <LoadRegion><ErrorBlock message={error} /></LoadRegion>,
    empty: <EmptyState />,
    list: null,
  };
  return map[state];
}

// CellLabel —— below `lg` the head row hides and a row's cells stack, so a cell names its column
// (on a phone "everyone" stood alone, with no "who can open" above it).
function CellLabel({ col }: { col: 'live' | 'who' }) {
  const t = useTranslations('adminPages.pagesView.columns');
  return <span className="lg:hidden block mono text-meta tracking-[0.14em] uppercase text-(--color-faint) mb-1">{t(col)}</span>;
}

// HomepageRow — the homepage's own row, first in the table. It is served at the site root `/` (the
// owner's domain, e.g. sijie.xyz), never at /p/home. All of its actions live here — edit / view live
// (→ `/`) / take down / delete. `home` may be absent on a brand-new instance before the default
// install finishes; the edit entry is always shown, the live/take-down/delete actions appear only
// once the page exists.
function HomepageRow({ home }: { home: MicrositeSummary | undefined }) {
  const t = useTranslations('adminPages.microsites');
  const tv = useTranslations('adminPages.pagesView');
  return (
    <tr
      className={`${ROW} gap-y-3 lg:items-start max-lg:border-t border-b border-(--color-rule) py-4`}
      data-testid="microsite-homepage-card"
    >
      <td className="min-w-0 col-span-full lg:col-span-3">
        <span className="block font-serif text-body text-(--color-ink)">{t('homepage.title')}</span>
        <span className="block mono text-meta text-(--color-faint) mt-1">{tv('homeAddress')}</span>
      </td>
      <td className="col-span-full lg:col-span-3"><CellLabel col="live" /><LiveState page={home} slug={HOMEPAGE_SLUG} bare /></td>
      <td className="col-span-full lg:col-span-2 font-serif text-body text-(--color-ink)"><CellLabel col="who" />{tv('who.everyone')}</td>
      <td className={`col-span-full lg:col-span-2 ${ACTIONS}`}>
        <HomepageEditLink />
        <HomepageLiveActions home={home} />
      </td>
    </tr>
  );
}

// HomepageEditLink — the always-present edit entry (keeps the `microsite-edit-homepage` testid the
// owner-homepage-edit-entry guard relies on). Links into the same mini-IDE at /admin/edit/home.
function HomepageEditLink() {
  const t = useTranslations('adminPages.microsites');
  return (
    <Link
      href={`/admin/edit/${HOMEPAGE_SLUG}`}
      className={`${ACTION} text-(--color-ink) underline underline-offset-4 hover:decoration-2`}
    >
      <span data-testid="microsite-edit-homepage">{t('edit')}</span>
    </Link>
  );
}

// HomepageLiveActions — view live / take down / delete, reusing the same action components as the
// table rows. ViewLiveLink already points the homepage at `/` (not /p/home). Only shown once the
// `home` page actually exists.
function HomepageLiveActions({ home }: { home: MicrositeSummary | undefined }) {
  return home !== undefined ? (
    <>
      <DeleteLink id={home.id} slug={home.slug} isHome />
      <ViewLiveLink page={home} />
      <TakeDownLink page={home} />
    </>
  ) : null;
}

// NewPageButton — start a fresh page in the editor route (create-on-save). It sits in the
// header's action slot, where every list's "create" lives.
function NewPageButton() {
  const t = useTranslations('adminPages.microsites');
  return (
    <Link href="/admin/edit/new" className="sm-btn sm-btn-solid sm-hit">
      <span data-testid="microsite-new">{t('newPage')}</span>
    </Link>
  );
}

function Intro() {
  const t = useTranslations('adminPages.pagesView');
  return (
    <p className="font-serif text-body text-(--color-muted) mb-6 lg:col-span-7">
      {t('intro')}
    </p>
  );
}

function ErrorBlock({ message }: { message: string }) {
  return (
    <p className="mono text-meta text-(--color-accent) mt-8" data-testid="microsites-error">
      {message}
    </p>
  );
}

function EmptyState() {
  const t = useTranslations('adminPages.pagesView');
  return (
    <p className="font-serif text-body italic text-(--color-muted) mt-8 lg:col-span-7">
      {t('empty')}
    </p>
  );
}

// PageRows —— the /p/ pages: their own tbody, so `microsites-list` names exactly the page rows.
// table → row → cell are each a subgrid, so a column of the table is whole tracks of the window
// grid (page 3 · what's live 3 · who can open 2 · actions 2). Below `lg` a row's cells stack and
// the head hides; each cell then carries its own column label.
function PageRows({ rows }: { rows: readonly MicrositeSummary[] }) {
  return (
    <tbody data-testid="microsites-list" className="contents">
      {rows.map((p) => <PageRow key={p.id} page={p} />)}
    </tbody>
  );
}

// ColumnHead —— four columns, the two questions in the middle: what's live, who can open. It sits
// above the homepage, so the homepage row is labelled too, even before there is any other page.
function ColumnHead() {
  const t = useTranslations('adminPages.pagesView.columns');
  const tm = useTranslations('adminPages.microsites.columns');
  return (
    <thead className="contents">
      <tr className={`${ROW} max-lg:hidden border-b border-(--color-rule) mono text-meta tracking-[0.14em] uppercase text-(--color-muted)`}>
        <th scope="col" className={`${TH} lg:col-span-3`}>{t('page')}</th>
        <th scope="col" className={`${TH} lg:col-span-3`}>{t('live')}</th>
        <th scope="col" className={`${TH} lg:col-span-2`}>
          {/* One 16px line, the help button centred on it: inline, its 24px hit area grew the
              line box and set this head 3px below the others. */}
          <span className="flex items-center h-4">
            {t('who')}<HelpTip id="microsite-access" text={tm('accessHelp')} label={tm('accessHelp')} term={t('who')} />
          </span>
        </th>
        <th scope="col" className={`${TH} lg:col-span-2`}>{t('actions')}</th>
      </tr>
    </thead>
  );
}

// PageRow — one row per page: the page (3 tracks) · what's live (3) · who can open (2) · actions (2).
// The title and the "edit" action both link to the page's own editor route /admin/edit/<slug>.
function PageRow({ page }: { page: MicrositeSummary }) {
  return (
    <tr data-row="microsite" data-testid={`microsite-row-${page.slug}`} className={`${ROW} lg:items-start border-b border-(--color-rule)/60`}>
      <PageCell page={page} />
      <td className={`${CELL} lg:col-span-3`}><CellLabel col="live" /><LiveState page={page} slug={page.slug} /></td>
      <td className={`${CELL} lg:col-span-2`}><CellLabel col="who" /><WhoCanOpen page={page} /></td>
      <ActionsCell page={page} />
    </tr>
  );
}

function PageCell({ page }: { page: MicrositeSummary }) {
  const t = useTranslations('adminPages.microsites');
  return (
    <td className={`${CELL} lg:col-span-3`}>
      <Link
        href={`/admin/edit/${page.slug}`}
        className="sm-hit block hover:opacity-70"
      >
        <span data-testid={`microsite-open-${page.slug}`} className="block font-serif text-body text-(--color-ink)">{page.title}</span>
        <span className="block mono text-meta text-(--color-faint) mt-1 break-all">
          {t('slugPath', { slug: page.slug })}
        </span>
      </Link>
    </td>
  );
}

// ActionsCell —— view, take down, delete. **What can go live must be revocable**:
// without the latter two, the rule "the owner takes it down in admin and visitors
// lose access" simply can't be carried out on this screen — the owner would need to
// open a Claude session and call MCP just to pull down what they just published
// (F-P-4).
function ActionsCell({ page }: { page: MicrositeSummary }) {
  return (
    // Two tracks hold the four actions on two lines; left-aligned so each line starts on the
    // column line (right-aligned, the first word of a line sat off it).
    <td className={`${CELL} lg:col-span-2 ${ACTIONS}`}>
      {/* Always-present actions first, the conditional take-down last, so delete keeps its place
          from row to row. */}
      <EditLink slug={page.slug} />
      <DeleteLink id={page.id} slug={page.slug} isHome={false} />
      <ViewLiveLink page={page} />
      <TakeDownLink page={page} />
    </td>
  );
}

// EditLink — the discoverable "edit" affordance: a link to the page's own editor route. Without it
// the owner saw only view/take-down/delete and couldn't tell how to edit ("看不见按键").
function EditLink({ slug }: { slug: string }) {
  const t = useTranslations('adminPages.microsites');
  return (
    <Link
      href={`/admin/edit/${slug}`}
      aria-label={`${t('edit')}: ${t('slugPath', { slug })}`}
      className={`${ACTION} text-(--color-ink) underline underline-offset-4 hover:decoration-2`}
    >
      <span data-testid={`microsite-edit-${slug}`}>{t('edit')}</span>
    </Link>
  );
}

function ViewLiveLink({ page }: { page: MicrositeSummary }) {
  const t = useTranslations('adminPages.microsites');
  // A plain <a>, not next/link: /p/<slug> is the vite-built page served by the backend, not a
  // route in this Next app. next/link tries a soft client navigation, finds no matching app
  // route, and never hard-navigates — the link looks clicked but the page never changes. A raw
  // anchor does the real cross-boundary navigation.
  // The reserved `home` page is served at `/` with <base href="/"> (homepage-served-at-root),
  // NOT at /p/home — that path 404s "asset not found" (its assets resolve against root). So the
  // homepage's live link points at `/`, every other page at /p/<slug>.
  const href = page.slug === HOMEPAGE_SLUG ? '/' : `/p/${page.slug}`;
  return page.has_live ? (
    <a
      href={href}
      aria-label={`${t('viewLive')}: ${href}`}
      className={`${ACTION} text-(--color-ink) underline underline-offset-4 hover:decoration-2`}
    >
      <span className="sm-g-next">{t('viewLive')}</span>
    </a>
  ) : (
    <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
      {t('noLiveBuild')}
    </span>
  );
}

// The TEMPLATES AVAILABLE block was removed: the four cards `press-kit / list-prose /
// menu / auto-now` were **pure i18n copy** — no template artifact exists anywhere in
// the repo, and `microsite.create` doesn't even accept a template parameter.
// Displaying four things the owner can't actually get is worse than showing nothing
// ([[names-that-lie]]). Once a real template exists, hook it back up.
