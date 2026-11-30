// CodeTable —— "people with a code": one row per code. A row says the code, for whom, its state in
// one of five words, why, and the one thing to do about it. The full card opens below its row.
//
// The five states (the names are fixed, see the design brief):
//   working     the code lets people in
//   ends soon   it stops working within a week
//   full        every place is taken; the next person cannot get in
//   ended       its last day has passed
//   turned off  you turned it off
//
// Columns (content tracks 3–12): code 3–4, for whom 5–6, state 7–8, why 9–10, action 11–12.

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { CodeCard } from '@/components/admin/sections/codes/CodeCard';
import type { CodeView } from '@/lib/admin/use-codes';
import { useStamp } from '@/lib/ui/use-stamp';

type CodeState = 'working' | 'soon' | 'full' | 'ended' | 'off';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Each state's tone and action. `act` names which handler the action uses. The state's word is
// codeUi.state.<state> and its action's words codeUi.action.<state>. No state's action
// is destructive: "turn off" lives once, in the opened card, and asks first. A destructive action
// in this slot would turn into "make a new code" the moment it ran, so a double click made a code.
type Act = 'share' | 'edit' | 'new';
const LOOK: Record<CodeState, { tone: string; act: Act }> = {
  working: { tone: 'text-(--color-acid)', act: 'share' },
  soon: { tone: 'text-(--color-amber)', act: 'edit' },
  full: { tone: 'text-(--color-amber)', act: 'edit' },
  ended: { tone: 'text-(--color-muted)', act: 'edit' },
  off: { tone: 'text-(--color-faint)', act: 'new' },
};

// A code that is turned off or ended: its code and label turn faint, as the opened card does.
const DEAD_STATES = new Set<CodeState>(['off', 'ended']);
const ROW_INK: Record<string, string> = { true: 'text-(--color-faint)', false: 'text-(--color-ink)' };

type Translator = ReturnType<typeof useTranslations>;
type Words = { t: Translator; day: (iso: string) => string };

const STATUS_STATE: Record<string, CodeState> = { revoked: 'off', expired: 'ended' };

function isFull(c: CodeView): boolean {
  const cap = c.max_members ?? 0;
  return cap > 0 && c.member_count >= cap;
}

// Time left before the code's last day, in ms; Infinity when it has no end.
function msLeft(c: CodeView): number {
  return c.expires_at ? new Date(c.expires_at).getTime() - Date.now() : Infinity;
}

// A code whose last day has passed is ended even when its stored status still says active.
const BY_TIME: readonly { below: number; state: CodeState }[] = [
  { below: 0, state: 'ended' },
  { below: WEEK_MS, state: 'soon' },
];

function timeState(c: CodeView): CodeState | undefined {
  const left = msLeft(c);
  return BY_TIME.find((b) => left < b.below)?.state;
}

function liveState(c: CodeView): CodeState {
  return timeState(c) ?? (isFull(c) ? 'full' : 'working');
}

export function codeState(c: CodeView): CodeState {
  return STATUS_STATE[c.status] ?? liveState(c);
}

// Dates read in the page's locale. A code ends on a calendar day, stored `${day}T23:59:59Z`: it is
// read in UTC (useStamp's utcDay), so a reader east of UTC sees the day the owner picked.

function places(c: CodeView, { t }: Words): string {
  return c.max_members
    ? t('placesCapped', { used: c.member_count, cap: c.max_members })
    : t('placesSoFar', { n: c.member_count });
}

const WHY: Record<CodeState, (c: CodeView, w: Words) => string> = {
  working: (c, w) => (c.expires_at
    ? w.t('whyUntil', { date: w.day(c.expires_at), places: places(c, w) })
    : w.t('whyOpen', { places: places(c, w) })),
  soon: (c, w) => w.t('whySoon', { date: w.day(c.expires_at ?? ''), places: places(c, w) }),
  full: (c, w) => w.t('whyFull', { cap: c.max_members ?? 0 }),
  ended: (c, w) => w.t('whyEnded', { date: w.day(c.expires_at ?? new Date().toISOString()) }),
  off: (_c, w) => w.t('whyOff'),
};

type Handlers = {
  onNew: () => void;
  onEdit: (c: CodeView) => void;
  onPreview: (c: CodeView) => void;
  onShowQR: (c: CodeView) => void;
  onRevoke: (c: CodeView) => void;
};

export function CodeTable({ codes, ...h }: { codes: readonly CodeView[] } & Handlers) {
  const [open, setOpen] = useState<string | null>(null);
  const t = useTranslations('adminAccess.codeUi');
  return (
    <div className="col-span-full grid grid-cols-subgrid" data-testid="code-list">
      <div className="col-span-full max-lg:hidden grid grid-cols-subgrid py-2 border-b border-(--color-rule) mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        <span className="col-span-2">{t('head.code')}</span>
        <span className="col-span-2">{t('head.forWhom')}</span>
        <span className="col-span-2">{t('head.state')}</span>
        <span className="col-span-2">{t('head.limits')}</span>
      </div>
      <ul className="col-span-full grid grid-cols-subgrid list-none p-0 m-0">
        {codes.map((c) => (
          <CodeRow key={c.id} code={c} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} {...h} />
        ))}
      </ul>
    </div>
  );
}

// The row toggle is named by its code alone; aria-expanded carries open/closed, and sm-g-more draws
// ▸ / ▾ from it.

function CodeRow({ code, open, onToggle, ...h }: { code: CodeView; open: boolean; onToggle: () => void } & Handlers) {
  const state = codeState(code);
  const look = LOOK[state];
  const t = useTranslations('adminAccess.codeUi');
  const stamp = useStamp();
  const ink = ROW_INK[String(DEAD_STATES.has(state))]!;
  return (
    <li className="col-span-full grid grid-cols-subgrid border-b border-(--color-rule)" data-testid={`code-row-${code.code}`} data-state={state}>
      <div className="col-span-full grid grid-cols-subgrid gap-y-1 py-4 lg:items-baseline">
        <button type="button" onClick={onToggle} aria-expanded={open} className={`sm-hit col-span-3 lg:col-span-2 text-left mono text-small ${ink} hover:underline underline-offset-4 sm-g-more`}>
          {code.code}
        </button>
        <span className={`col-span-3 lg:col-span-2 font-serif text-body ${ink} truncate`}>{code.label}</span>
        <span className={`col-span-2 mono text-meta uppercase tracking-[0.12em] whitespace-nowrap ${look.tone}`}>{t(`state.${state}`)}</span>
        <span className="col-span-4 lg:col-span-2 font-serif text-small text-(--color-muted)">{WHY[state](code, { t, day: stamp.utcDay })}</span>
        <span className="col-span-full lg:col-span-2 lg:justify-self-end">
          <RowAction code={code} state={state} {...h} />
        </span>
      </div>
      {open ? <CodeCard code={code} onEdit={h.onEdit} onPreview={h.onPreview} onShowQR={h.onShowQR} onRevoke={h.onRevoke} /> : null}
    </li>
  );
}

// Every row action reads as an ordinary link; none is destructive.
const ACTION_CLASS = 'sm-hit inline-flex items-center text-left lg:text-right mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2';

// The one action, then — for a code that is turned off — the way back to what they asked.
function RowAction({ code, state, onNew, onEdit, onShowQR }: { code: CodeView; state: CodeState } & Handlers) {
  const look = LOOK[state];
  const t = useTranslations('adminAccess.codeUi');
  const label = t(`action.${state}`);
  const run: Record<Act, () => void> = { share: () => onShowQR(code), edit: () => onEdit(code), new: () => onNew() };
  return (
    <span className="flex flex-col items-start lg:items-end gap-1">
      <button type="button" onClick={run[look.act]} aria-label={`${label}: ${code.code}`} className={ACTION_CLASS} data-testid={`code-action-${code.code}`}>{label}</button>
      <VisitsLink code={code} show={state === 'off'} />
    </span>
  );
}

function VisitsLink({ code, show }: { code: CodeView; show: boolean }) {
  const t = useTranslations('adminAccess.codeUi');
  return show ? (
    <Link href={`/admin/conversations?code=${encodeURIComponent(code.code)}`} aria-label={`${t('whatTheyAsked')}: ${code.code}`} className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)">
      <span className="sm-g-next">{t('whatTheyAsked')}</span>
    </Link>
  ) : null;
}
