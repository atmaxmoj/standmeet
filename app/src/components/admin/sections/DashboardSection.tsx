// DashboardSection —— /admin/dashboard, the page an owner lands on: "today".
//
// It answers one question first: can a stranger get an answer from this page yet. Three things must
// hold (an AI to answer with, something written, a way in), and they live in three different
// sections, so this page is the one place that strings them into a path. While any is missing the
// page shows the three steps and which one is next. Once all three hold, it shows who can ask right
// now, what is waiting on the owner, and who came.
//
// Layout: the window's twelve columns; the content is columns 3–12 (ten tracks here). Every row is a
// subgrid, so the parts INSIDE a row sit on column lines too: a row's label starts on column 3, its
// sentence on the next line over, its action ends on a column's right edge. Rows are separated by a
// hairline, not boxed: a box's padding would pull its text off the line.
// Type: the six-step scale only.

'use client';

import { useTranslations } from 'next-intl';

import Link from 'next/link';

import type { DashboardRecentRow } from '@/lib/admin/dashboard-fetch';
import { useRecentConversations } from '@/lib/admin/use-recent-conversations';
import { useStamp } from '@/lib/ui/use-stamp';
import {
  isReady,
  readiness,
  useAdminDashboard,
  type ActionItem,
  type DashboardStats,
  type Readiness,
} from '@/lib/admin/use-admin-dashboard';
import { needsItems } from '@/lib/admin/dashboard-view';
import { navMessageKey } from '@/lib/admin/nav';
import { KICKER_CLS } from '@/components/admin/SectionHeader';
import { LoadRegion } from '@/components/admin/ListPane';

const ROW = 'col-span-full grid grid-cols-subgrid gap-y-2 border-t';
const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';
const SAY = 'font-serif text-body text-(--color-muted)';
const PRIMARY = 'sm-hit sm-btn sm-btn-solid';
// The → (sm-g-next) goes on an inner words span: on the inline-flex link itself the ::after becomes
// a flex item and the underline runs under it.
const QUIET = 'sm-hit inline-flex items-center mono text-small text-(--color-ink) underline underline-offset-4 hover:decoration-2';

export function DashboardSection() {
  const { stats, error } = useAdminDashboard();
  return (
    <div data-testid="dashboard" className="gap-y-6">
      <TodayHead stats={stats} />
      <TodayBody stats={stats} />
      <ErrorBlock msg={error} />
    </div>
  );
}

// TodayHead —— one sentence that is the page's verdict. Before the numbers arrive it says nothing
// (a dash): a sentence about zero is a claim, and nothing is known yet (F-L-52).
function TodayHead({ stats }: { stats: DashboardStats | null }) {
  const t = useTranslations('adminShell.dashboard.today');
  const nav = useTranslations('adminNav');
  // A div, not <header>: the phone stylesheet gives every <header> its own side padding, which
  // would pull this block off the grid's left edge.
  // The page's name is the sidebar's word for it, read from the same source (F-N-3).
  return (
    <div className="flex flex-col gap-2 pt-2 pb-2">
      {/* The same look as every other section's kicker (SectionHeader's KICKER_CLS). */}
      <div className={KICKER_CLS} data-testid="section-title">
        {nav(navMessageKey('dashboard'))}
      </div>
      <h1 className="font-serif text-display text-(--color-ink) text-balance" data-testid="today-verdict">
        {stats === null ? '—' : verdict(t, stats)}
      </h1>
    </div>
  );
}

// verdict —— the headline says exactly who can ask, so it can never disagree with the rows under
// it: steps left, or "anyone with the link", or "people with a code".
function verdict(t: ReturnType<typeof useTranslations>, stats: DashboardStats): string {
  const r = readiness(stats);
  const left = [r.ai, r.written, r.shared].filter((done) => !done).length;
  const who = stats.publicChat === 'true' ? 'headOpen' : 'headCodes';
  return isReady(r) ? t(who, { n: stats.conversationsCount }) : t('headSteps', { n: left });
}

function TodayBody({ stats }: { stats: DashboardStats | null }) {
  return stats === null ? null : <TodayLoaded stats={stats} />;
}

function TodayLoaded({ stats }: { stats: DashboardStats }) {
  const r = readiness(stats);
  return (
    <>
      {isReady(r) ? <Reach stats={stats} /> : <Steps r={r} stats={stats} />}
      <NeedsYourHand stats={stats} />
      <RecentVisitors />
    </>
  );
}

// ── not ready: the three steps ────────────────────────────────────────────────
// Columns (window): the steps run 3–9, the aside 10–12. Inside a step: its number and state on
// column 3, its sentence from column 4, its action ending on column 9.

type StepKey = 'ai' | 'written' | 'shared';
const STEPS: readonly { key: StepKey; href: string }[] = [
  { key: 'ai', href: '/admin/providers' },
  { key: 'written', href: '/admin/wiki' },
  { key: 'shared', href: '/admin/codes' },
];

function Steps({ r, stats }: { r: Readiness; stats: DashboardStats }) {
  const t = useTranslations('adminShell.dashboard.today');
  const next = STEPS.find((s) => !r[s.key])?.key;
  return (
    <>
      <ol className="col-span-full lg:col-span-7 grid grid-cols-subgrid list-none p-0 m-0" data-testid="today-steps">
        {STEPS.map((s, i) => (
          <Step key={s.key} n={i + 1} step={s.key} href={s.href} done={r[s.key]} now={s.key === next} stats={stats} />
        ))}
      </ol>
      <aside className="col-span-full lg:col-span-3 flex flex-col gap-2 py-6 border-t border-(--color-rule)">
        <p className={SAY}>{t('claudeHint')}</p>
        <Link href="/admin/api-mcp" className={QUIET}><span className="sm-g-next">{t('claudeCta')}</span></Link>
      </aside>
    </>
  );
}

// A step is in one of three states, and each state has its own rule, tone and line of copy.
type StepState = 'done' | 'now' | 'later';
const STEP_LOOK: Record<StepState, { rule: string; tone: string; line: 'done' | 'todo' }> = {
  done: { rule: 'border-(--color-rule)', tone: 'text-(--color-acid)', line: 'done' },
  now: { rule: 'border-(--color-ink)', tone: 'text-(--color-accent)', line: 'todo' },
  later: { rule: 'border-(--color-rule) border-dashed', tone: 'text-(--color-muted)', line: 'todo' },
};

function stepState(done: boolean, now: boolean): StepState {
  return done ? 'done' : now ? 'now' : 'later';
}

function Step({ n, step, href, done, now, stats }: {
  n: number; step: StepKey; href: string; done: boolean; now: boolean; stats: DashboardStats;
}) {
  const t = useTranslations('adminShell.dashboard.today');
  const state = stepState(done, now);
  const look = STEP_LOOK[state];
  return (
    <li className={`${ROW} py-6 ${look.rule}`} data-testid={`today-step-${step}`} data-state={state}>
      <div className={`col-span-full lg:col-span-1 mono text-small ${look.tone}`}>{n} · {t(`state.${state}`)}</div>
      <div className="col-span-full lg:col-span-4 flex flex-col gap-1">
        <div className="font-serif text-lead text-(--color-ink)">{t(`steps.${step}.title`)}</div>
        <div className={SAY}>
          {t(`steps.${step}.${look.line}`, { notes: stats.notesCount, codes: stats.codesLive })}
        </div>
      </div>
      <div className="col-span-full lg:col-span-2 lg:justify-self-end">
        <StepAction show={state === 'now'} href={href} label={t(`steps.${step}.cta`)} />
      </div>
    </li>
  );
}

// Only the step that is next carries the action: one primary control on the screen.
function StepAction({ show, href, label }: { show: boolean; href: string; label: string }) {
  // The glyph sits on an inner words span: on the .sm-btn itself it would add the flex gap to the nbsp.
  return show ? <Link href={href} className={PRIMARY}><span className="sm-g-next">{label}</span></Link> : null;
}

// ── ready: who can ask right now ──────────────────────────────────────────────
// Three rows across columns 3–12. Inside a row: who (3–4), the state (5–6), why (7–10), the way to
// change it ending on column 12.

// What a visitor with no code gets, as the public pages report it. Each state names where the one
// action that changes it lives.
type PublicState = 'open' | 'spent' | 'closed';
export const PUBLIC_STATE: Record<string, PublicState> = { true: 'open', spent: 'spent' };
export const PUBLIC_LOOK: Record<PublicState, { tone: string; href: string }> = {
  open: { tone: 'text-(--color-acid)', href: '/admin/codes' },
  spent: { tone: 'text-(--color-amber)', href: '/admin/providers' },
  closed: { tone: 'text-(--color-amber)', href: '/admin/codes' },
};

function Reach({ stats }: { stats: DashboardStats }) {
  const t = useTranslations('adminShell.dashboard.today.reach');
  const open = PUBLIC_STATE[stats.publicChat] ?? 'closed';
  const look = PUBLIC_LOOK[open];
  return (
    <ul className="col-span-full grid grid-cols-subgrid list-none p-0 m-0" data-testid="today-reach">
      <ReachRow
        testid="reach-public" who={t('publicLabel')} tone={look.tone}
        state={t(`public.${open}.state`)} why={t(`public.${open}.why`, { n: stats.publicCount })}
        href={look.href} cta={t(`public.${open}.cta`)}
      />
      <ReachRow
        testid="reach-codes" who={t('codesLabel')} tone="text-(--color-ink)"
        state={t('codesState', { n: stats.codesLive })} why={t('codesWhy')}
        href="/admin/codes" cta={t('codesCta')}
      />
      <ReachRow
        testid="reach-notes" who={t('notesLabel')} tone="text-(--color-ink)"
        state={t('notesState', { n: stats.notesCount })} why={t('notesWhy', { n: stats.publicCount })}
        href="/admin/wiki" cta={t('notesCta')}
      />
    </ul>
  );
}

function ReachRow({ testid, who, tone, state, why, href, cta }: {
  testid: string; who: string; tone: string; state: string; why: string; href: string; cta: string;
}) {
  return (
    <li className={`${ROW} lg:items-baseline py-4 border-(--color-rule)`} data-testid={testid}>
      <div className={`col-span-full lg:col-span-2 ${LABEL}`}>{who}</div>
      <div className={`col-span-full lg:col-span-2 font-serif text-lead ${tone}`}>{state}</div>
      <p className={`col-span-full lg:col-span-4 ${SAY}`}>{why}</p>
      <div className="col-span-full lg:col-span-2 lg:justify-self-end">
        <Link href={href} className={QUIET}><span className="sm-g-next">{cta}</span></Link>
      </div>
    </li>
  );
}

// ── both states: what waits on the owner, and who came ───────────────────────
// Columns: waiting on you 3–7, recent visitors 8–12.

const HALF = 'col-span-full sm:col-span-6 lg:col-span-5 flex flex-col gap-2 pt-4 border-t border-(--color-ink)';

// NeedsYourHand —— the sentence on this screen most likely to be taken at face value: say "nothing
// needs your attention" and the owner stops checking. It is only spoken from loaded numbers.
function NeedsYourHand({ stats }: { stats: DashboardStats }) {
  const t = useTranslations('adminShell.dashboard');
  const items = needsItems(stats) ?? [];
  return (
    <section className={HALF} data-testid="needs-hand">
      <h2 className={`${LABEL} m-0 min-h-6 flex items-center`}>{t('needsTitle')}</h2>
      <NeedsRows items={items} />
    </section>
  );
}

function NeedsRows({ items }: { items: ActionItem[] }) {
  const t = useTranslations('adminShell.dashboard');
  return items.length === 0
    ? <p className={SAY}>{t('nothingPending')}</p>
    : (
      <ul className="flex flex-col list-none p-0 m-0" data-testid="dashboard-needs">
        {items.map((i) => <NeedRow key={i.key} item={i} />)}
      </ul>
    );
}

function NeedRow({ item }: { item: ActionItem }) {
  const t = useTranslations('adminShell.dashboard');
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 border-b border-(--color-rule) last:border-b-0">
      <div className="flex flex-col gap-1">
        <div className="font-serif text-body text-(--color-ink)">{t(`needs.${item.labelKey}`, { n: item.n ?? 0 })}</div>
        <div className={SAY}>{t(`needs.${item.subKey}`)}</div>
      </div>
      <Link href={item.href} className={QUIET}>
        <span data-testid={`dashboard-jump-${item.key}`} className="sm-g-next">{t('review')}</span>
      </Link>
    </li>
  );
}

function RecentVisitors() {
  const t = useTranslations('adminShell.dashboard');
  const { rows } = useRecentConversations();
  return (
    <section className={HALF}>
      <div className="flex items-center justify-between gap-4 min-h-6">
        <h2 className={`${LABEL} m-0`}>{t('recentTitle')}</h2>
        <Link href="/admin/conversations" className={QUIET}><span className="sm-g-next">{t('all')}</span></Link>
      </div>
      <RecentVisitorsList rows={rows} />
    </section>
  );
}

// Three answers that must not look alike: not known yet (a dash), could not be read (an error), read
// and empty (a sentence). The first two share one LoadRegion, mounted from the dash on, so the error
// is announced when it replaces the dash.
function RecentVisitorsList({ rows }: { rows: readonly DashboardRecentRow[] | null | undefined }) {
  return rows
    ? <RecentVisitorsRows rows={rows} />
    : <LoadRegion><RecentVisitorsNotRead failed={rows === null} /></LoadRegion>;
}

function RecentVisitorsNotRead({ failed }: { failed: boolean }) {
  const t = useTranslations('adminShell.dashboard');
  return failed
    ? <p className="font-serif text-body text-(--color-accent)" data-testid="dash-recent-error">{t('recentError')}</p>
    : <p className="mono text-small text-(--color-faint)">—</p>;
}

function RecentVisitorsRows({ rows }: { rows: readonly DashboardRecentRow[] }) {
  const t = useTranslations('adminShell.dashboard');
  return rows.length === 0
    ? <p className={SAY}>{t('noConversations')}</p>
    : (
      <ul className="flex flex-col list-none p-0 m-0">
        {rows.map((r) => <RecentVisitorRow key={r.id} row={r} />)}
      </ul>
    );
}

function RecentVisitorRow({ row }: { row: DashboardRecentRow }) {
  const t = useTranslations('adminShell.dashboard');
  const stamp = useStamp();
  return (
    <li className="flex items-baseline justify-between gap-4 py-3 border-b border-(--color-rule) last:border-b-0">
      <div className="flex flex-col gap-1">
        <div className="font-serif text-body text-(--color-ink)">{row.visitor}</div>
        {/* Scanned for freshness, so relative time; the exact value is in the title (UX-46). */}
        <div className={SAY} title={stamp.minute(row.last)}>
          {t('visitorMeta', { label: row.code_label, turns: row.turns, last: stamp.ago(row.last) })}
        </div>
      </div>
      <PrivHits n={row.private_hits} />
    </li>
  );
}

function PrivHits({ n }: { n: number }) {
  const t = useTranslations('adminShell.dashboard');
  return n > 0 ? <span className="mono text-meta text-(--color-muted)">{t('privHits', { n })}</span> : null;
}

function ErrorBlock({ msg }: { msg: string | null }) {
  // The status region stays in the page; only its text changes, so a failure is announced.
  return (
    <p role="status" className="m-0">
      {msg === null ? null : <span className="block font-serif text-body text-(--color-accent)" data-testid="dashboard-error">{msg}</span>}
    </p>
  );
}
