// MonitorSection —— /admin/monitor. Who came, where from, and what they read
// (docs/design/monitor.md §10).
//
// Two panels, in the order an owner reads them: five numbers, then the events those numbers are
// made of. The feed is there because a summary cannot be checked against itself — seeing "12
// views" is only useful if you can also see which twelve.
//
// Bots are counted apart and never mixed into the four human numbers. A crawler visit is real
// information (a link pasted into a group chat, an AI reading the corpus), but it is not a
// reader, and adding it to "viewers" would make every other number a lie.

'use client';

import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import { LoadMore } from '@/components/admin/LoadMore';
import { Headline, useKindWord, useSurfaceWord, usePlainWords } from '@/components/admin/sections/monitor-words';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { ListPane } from '@/components/admin/ListPane';
import { Toggle } from '@/components/atoms/Toggle';
import {
  useMonitor, MONITOR_WINDOWS, toSessionCells,
  type FeedView, type MonitorHook, type MonitorRow, type MonitorSession, type SessionCells,
  type MonitorSummary, type MonitorWindow,
} from '@/lib/admin/use-monitor';
import { useMonitoringSwitch } from '@/lib/admin/use-monitoring';
import { useEffectErrorToast } from '@/lib/ui/toast';
import { useStamp } from '@/lib/ui/use-stamp';

// MonitorTab —— which single view is on screen. The sessions table and the event feed used to
// stack on one long page; now a tab row (below the window picker) shows exactly one at a time.
type MonitorTab = 'feed' | 'sessions';

export function MonitorSection() {
  const t = usePlainWords();
  const hook = useMonitor();
  useEffectErrorToast(hook.error);
  const [tab, setTab] = useState<MonitorTab>('feed');
  return (
    // One root, not a fragment: the shell makes each of its children a subgrid.
    <div>
      <SectionHeader
        kicker={t('kicker')}
        slug="monitor"
        count={undefined}
      />
      <p className="font-serif text-body text-(--color-muted) mb-6 lg:col-span-7">
        {t('intro')}
      </p>
      <CollectionSwitch />
      <WindowPicker current={hook.window} onPick={hook.setWindow} />
      <Headline summary={hook.summary} window={hook.window} />
      <Summary summary={hook.summary} />
      <TabBar tab={tab} onPick={setTab} />
      {tab === 'feed' ? <FeedPanel hook={hook} /> : <SessionsPanel hook={hook} />}
    </div>
  );
}

// From `lg` a table is laid on the content's ten columns: the table, its head, its body and each
// row pass the tracks down, and every cell takes whole columns. Below `lg` it is an ordinary table
// that scrolls sideways.
const ON_GRID = 'lg:col-span-full lg:grid lg:grid-cols-subgrid';
const SCROLL = `max-lg:overflow-x-auto ${ON_GRID}`;
// A tab or a window choice: its own two columns, so each one's words start on a column line.
const PICK = 'sm-hit inline-flex items-center col-span-2 justify-self-start whitespace-nowrap';
// A phone has six columns: each feed/sessions tab takes three, so its label fits; a longer label
// (another language) wraps inside its box instead of running past its column.
const TAB_PICK = 'sm-hit inline-flex items-center col-span-3 sm:col-span-2 justify-self-start';
const TD = 'py-2 max-lg:pr-4 max-lg:whitespace-nowrap min-w-0 break-words';
const TH = 'py-2 max-lg:pr-4 max-lg:whitespace-nowrap min-w-0 break-normal';
// The feed's six columns: time 3–4, surface 5, event 6–7, what 8–9, from 10, who 11–12. The time
// ("37 minutes ago", its full minute as the title) takes two, so it stays on one line from 1024.
const FEED_SPANS = [
  'lg:col-span-2', 'lg:col-span-1', 'lg:col-span-2', 'lg:col-span-2', 'lg:col-span-1', 'lg:col-span-2',
] as const;

// CollectionSwitch —— the owner's traffic-collection master switch (monitor.md §8). Off collects
// nothing new; the numbers below then only ever reflect what was recorded while it was on. It sits
// above the window picker because it governs whether there is anything to show at all.
// The switch stays enabled while the saved state loads: a press then says "still loading…" in the
// state line (role="status") instead of flipping a value it has not read yet.
const STATE_KEY: Record<string, string> = { true: 'collectionOn', false: 'collectionOff' };

function stateKey(enabled: boolean, waiting: boolean): string {
  return waiting ? 'stillLoading' : STATE_KEY[String(enabled)]!;
}

function CollectionSwitch() {
  const t = usePlainWords();
  const s = useMonitoringSwitch();
  const [early, setEarly] = useState(false);
  const stateId = useId();
  const nameId = useId();
  const press = () => (s.loading ? setEarly(true) : s.toggle());
  return (
    <div
      data-testid="monitor-collection"
      // Columns: the switch and its name 3–5, what it is doing now 6–12.
      className="col-span-full grid grid-cols-subgrid gap-y-2 items-center mb-6 pb-5 border-b border-(--color-rule)"
    >
      {/* The name first, so its words start on the column line; the switch follows it. */}
      <span className="col-span-full lg:col-span-3 flex items-center gap-3">
        <span id={nameId} className="font-serif text-small text-(--color-ink)">
          {t('collection')}
        </span>
        <Toggle
          on={s.enabled}
          onToggle={press}
          busy={s.saving}
          labelledBy={nameId}
          describedBy={stateId}
          testid="monitor-collection-toggle"
        />
      </span>
      <span id={stateId} role="status" data-testid="monitor-collection-state" className="col-span-full lg:col-span-7 font-serif text-small text-(--color-faint)">
        {t(stateKey(s.enabled, early && s.loading))}
      </span>
    </div>
  );
}

// TabBar —— the second row of tabs (under the window picker) that picks feed vs sessions. Both are
// counted over the same window; the window picker above still governs both.
function TabBar({ tab, onPick }: { tab: MonitorTab; onPick: (t: MonitorTab) => void }) {
  const t = usePlainWords();
  return (
    // Two columns per tab, from column 3 (three each on a phone).
    <div data-testid="monitor-tabs" className="col-span-full grid grid-cols-subgrid items-baseline mb-6">
      <TabButton tab="feed" active={tab === 'feed'} onPick={onPick} label={t('feed')} />
      <TabButton tab="sessions" active={tab === 'sessions'} onPick={onPick} label={t('sessionsHeading')} />
    </div>
  );
}

function TabButton({ tab, active, onPick, label }: {
  tab: MonitorTab; active: boolean; onPick: (t: MonitorTab) => void; label: string;
}) {
  return (
    <button
      type="button"
      data-testid={`monitor-tab-${tab}`}
      aria-pressed={active}
      onClick={() => onPick(tab)}
      className={`${TAB_PICK} mono text-meta tracking-[0.14em] uppercase ${
        active
          ? 'text-(--color-accent) border-b border-(--color-accent)'
          : 'text-(--color-muted) hover:text-(--color-ink)'
      }`}
    >
      {label}
    </button>
  );
}

// FeedPanel —— the event feed, a page at a time from the server. loading / empty keep their own
// renderings (a heading over nothing reads as "no visitors"); the rows case can load more.
function FeedPanel({ hook }: { hook: MonitorHook }) {
  const t = usePlainWords();
  const byView: Record<FeedView, ReactNode> = {
    loading: <p data-testid="monitor-loading" className="font-serif text-body text-(--color-muted)">
      {t('loading')}
    </p>,
    empty: <p data-testid="monitor-empty" className="font-serif text-body text-(--color-muted)">
      {t('empty')}
    </p>,
    rows: <>
      <FeedTable rows={hook.rows} />
      <LoadMore page={hook.feedPage} testid="monitor-feed-load-more" />
    </>,
  };
  return byView[hook.view];
}

// SessionsPanel —— the per-viewer table, a page at a time from the server. Empty is the
// fresh-instance normal, rendered as a note rather than a bare heading.
function SessionsPanel({ hook }: { hook: MonitorHook }) {
  const t = usePlainWords();
  // ListPane, not `sessions.length === 0`: a failed load is also an empty array, and it must not
  // wear the empty state's clothes (error/loading are checked before the count).
  return (
    <ListPane
      status={hook.status}
      count={hook.sessions.length}
      empty={(
        <p data-testid="monitor-sessions-empty" className="font-serif text-body text-(--color-muted)">
          {t('empty')}
        </p>
      )}
    >
      <SessionsTable sessions={hook.sessions} />
      <LoadMore page={hook.sessionsPage} testid="monitor-sessions-load-more" />
    </ListPane>
  );
}

// WindowPicker —— the span every number below is counted over.
//
// Above the numbers, not beside the feed: it governs both panels, and a control that sits next to
// one of the two things it changes reads as belonging to that one.
function WindowPicker(
  { current, onPick }: { current: MonitorWindow; onPick: (w: MonitorWindow) => void },
) {
  const t = usePlainWords();
  return (
    // Columns: the label 3–4, then two columns per span from column 5.
    <div data-testid="monitor-window" className="col-span-full grid grid-cols-subgrid gap-y-2 items-baseline mb-5">
      <span className="col-span-full lg:col-span-2 mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
        {t('window')}
      </span>
      {MONITOR_WINDOWS.map((w) => (
        <WindowButton key={w} window={w} active={w === current} onPick={onPick} />
      ))}
    </div>
  );
}

function WindowButton({ window, active, onPick }: {
  window: MonitorWindow; active: boolean; onPick: (w: MonitorWindow) => void;
}) {
  const t = usePlainWords();
  return (
    <button
      type="button"
      data-testid={`monitor-window-${window}`}
      // aria-pressed, not only a colour. Which span is showing is the difference between two
      // readings of the same panel, and a reader who cannot see the colour has no other cue.
      aria-pressed={active}
      onClick={() => onPick(window)}
      className={`${PICK} mono text-meta tracking-[0.14em] uppercase ${
        active
          ? 'text-(--color-accent) border-b border-(--color-accent)'
          : 'text-(--color-muted) hover:text-(--color-ink)'
      }`}
    >
      {t(`windows.${window}`)}
    </button>
  );
}

function Summary({ summary }: { summary: MonitorSummary }) {
  const t = usePlainWords();
  return (
    <div
      data-testid="monitor-summary"
      // Five numbers, two columns each (3–4 … 11–12), between two rules — no cells: a cell's
      // padding would start each number off its column line.
      className="col-span-full grid grid-cols-subgrid gap-y-6 border-y border-(--color-rule) py-5 mb-8"
    >
      <Stat testid="stat-viewers" label={t('viewers')} value={summary.viewers} hint={t('viewersHint')} />
      <Stat testid="stat-visits" label={t('visits')} value={summary.visits} hint={t('visitsHint')} />
      <Stat testid="stat-views" label={t('views')} value={summary.views} hint={t('viewsHint')} />
      <Stat testid="stat-events" label={t('events')} value={summary.events} hint={t('eventsHint')} />
      <Stat testid="stat-bots" label={t('bots')} value={summary.bots} hint={t('botsHint')} muted />
    </div>
  );
}

function Stat(props: {
  testid: string; label: string; value: number; hint: string; muted?: boolean;
}) {
  return (
    <div className="col-span-3 sm:col-span-4 lg:col-span-2" data-testid={props.testid}>
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {props.label}
      </div>
      <div
        data-testid={`${props.testid}-value`}
        className={`font-serif text-display mt-2 ${
          props.muted ? 'text-(--color-muted)' : 'text-(--color-ink)'
        }`}
      >
        {props.value}
      </div>
      <div className="font-serif text-meta text-(--color-muted) mt-2">{props.hint}</div>
    </div>
  );
}

// Sessions —— the per-viewer breakdown, the summary's numbers made legible as PEOPLE. Each row is
// one viewer (a monthly-salted hash, never an identity): its visits + views, where it came from,
// on what browser/os/device, and when last seen. Bots are flagged in place, not hidden.
function SessionsTable({ sessions }: { sessions: readonly MonitorSession[] }) {
  const t = usePlainWords();
  const captionId = useId();
  const stamp = useStamp();
  return (
    // Ten columns: country and city share one ("Germany · Berlin"), so the last-seen stamp ("44
    // minutes ago", its full minute as the title) takes two and stays on one line from 1024.
    // No visible heading: the active tab right above already names this table; the sr-only
    // caption names it for a screen reader, and the region takes its name from the caption.
    <div data-testid="monitor-sessions" className="col-span-full grid grid-cols-subgrid mb-6">
      {/* Below `lg` the table scrolls sideways as a native table, so each head stays over its
          column. The wrapper is a named, focusable region so a keyboard can scroll it. */}
      <div className={`col-span-full ${SCROLL}`} tabIndex={0} role="region" aria-labelledby={captionId}>
        <table className={`w-full border-collapse ${ON_GRID}`}>
          <caption id={captionId} className="sr-only">{t('sessionsHeading')}</caption>
          <thead className={ON_GRID}>
            <tr className={`mono text-meta tracking-[0.14em] uppercase text-(--color-faint) text-left ${ON_GRID}`}>
              <Th>{t('colSession')}</Th><Th>{t('visits')}</Th><Th>{t('views')}</Th>
              <Th>{t('colCountry')} · {t('colCity')}</Th><Th>{t('colNetwork')}</Th>
              <Th>{t('colBrowser')}</Th>
              <Th>{t('colOs')}</Th><Th>{t('colDevice')}</Th><Th span="lg:col-span-2">{t('colLastSeen')}</Th>
            </tr>
          </thead>
          <tbody className={ON_GRID}>
            {sessions.map((s) => <SessionRow key={s.viewer_id} cells={toSessionCells(s, stamp)} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// A head breaks between words only (break-normal): mid-word breaks made "SESSIO/N" at 1024. Cells
// keep break-words, for a long value with no spaces.
function Th({ children, span = 'lg:col-span-1' }: { children: ReactNode; span?: string }) {
  return <th scope="col" className={`${TH} font-normal ${span}`}>{children}</th>;
}

// SessionRow —— all display + fallback decisions were made in toSessionCells, so this only places
// strings into testid'd cells (the presentation layer holds no branches).
function SessionRow({ cells }: { cells: SessionCells }) {
  return (
    <tr data-testid="monitor-session-row" className={`border-b border-(--color-rule) align-baseline ${ON_GRID}`}>
      <Cell testid="monitor-session-id" mono>{cells.id}</Cell>
      <Cell testid="monitor-session-visits" mono>{cells.visits}</Cell>
      <Cell testid="monitor-session-views" mono>{cells.views}</Cell>
      <td className={`${TD} lg:col-span-1 text-(--color-ink) font-serif text-small`}>
        <span data-testid="monitor-session-country">{cells.country}</span> · <span data-testid="monitor-session-city">{cells.city}</span>
      </td>
      <Cell testid="monitor-session-network" mono>{cells.network}</Cell>
      <Cell testid="monitor-session-browser">{cells.browser}</Cell>
      <Cell testid="monitor-session-os">{cells.os}</Cell>
      <Cell testid="monitor-session-device">{cells.device}</Cell>
      <Cell testid="monitor-session-lastseen" mono title={cells.lastSeenFull} span="lg:col-span-2">{cells.lastSeen}</Cell>
    </tr>
  );
}

function Cell({ testid, children, mono, title, span = 'lg:col-span-1' }: {
  testid: string; children: ReactNode; mono?: boolean; title?: string; span?: string;
}) {
  return (
    <td
      data-testid={testid}
      title={title}
      className={`${TD} ${span} text-(--color-ink) ${mono ? 'mono text-meta' : 'font-serif text-small'}`}
    >
      {children}
    </td>
  );
}

function FeedTable({ rows }: { rows: readonly MonitorRow[] }) {
  const t = usePlainWords();
  const captionId = useId();
  return (
    // No visible heading: the active tab right above already names this table; the sr-only caption
    // names it, and the region takes its name from the caption.
    <div data-testid="monitor-feed" className="col-span-full grid grid-cols-subgrid">
      <div className={`col-span-full ${SCROLL}`} tabIndex={0} role="region" aria-labelledby={captionId}>
        <table className={`w-full border-collapse ${ON_GRID}`}>
          <caption id={captionId} className="sr-only">{t('feed')}</caption>
          <thead className={ON_GRID}>
            <tr className={`mono text-meta tracking-[0.14em] uppercase text-(--color-faint) text-left ${ON_GRID}`}>
              <Th span={FEED_SPANS[0]}>{t('colTime')}</Th>
              <Th span={FEED_SPANS[1]}>{t('colSurface')}</Th>
              <Th span={FEED_SPANS[2]}>{t('colEvent')}</Th>
              <Th span={FEED_SPANS[3]}>{t('colWhat')}</Th>
              <Th span={FEED_SPANS[4]}>{t('colFrom')}</Th>
              <Th span={FEED_SPANS[5]}>{t('colWho')}</Th>
            </tr>
          </thead>
          <tbody className={ON_GRID}>
            {rows.map((r) => <Row key={r.id} row={r} viewLabel={t('eventView')} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Row({ row, viewLabel }: { row: MonitorRow; viewLabel: string }) {
  const surfaceWord = useSurfaceWord();
  const kindWord = useKindWord();
  const stamp = useStamp();
  return (
    <tr
      data-testid="monitor-row" data-row-id={row.id}
      className={`border-b border-(--color-rule) align-baseline ${ON_GRID}`}
    >
      <td className={`${TD} ${FEED_SPANS[0]} mono text-meta text-(--color-muted)`} title={stamp.minute(row.time)}>
        {stamp.ago(row.time)}
      </td>
      <td className={`${TD} ${FEED_SPANS[1]} mono text-meta text-(--color-muted)`}>
        {surfaceWord(row.surface)}
      </td>
      <td data-testid="monitor-row-kind" className={`${TD} ${FEED_SPANS[2]} mono text-meta text-(--color-muted)`}>
        {row.kind === '' ? viewLabel : kindWord(row.kind)}
      </td>
      <td className={`py-2 max-lg:pr-4 min-w-0 break-words ${FEED_SPANS[3]}`}>
        <span data-testid="monitor-row-what" className="font-serif text-small text-(--color-ink)">{row.what}</span>
      </td>
      <td className={`${TD} ${FEED_SPANS[4]} mono text-meta text-(--color-muted)`}>
        {row.from}
      </td>
      <td className={`${TD} ${FEED_SPANS[5]} mono text-meta text-(--color-muted)`}>
        {row.who}
      </td>
    </tr>
  );
}
