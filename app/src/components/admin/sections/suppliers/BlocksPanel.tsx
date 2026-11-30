// BlocksPanel — the admin "blocks" card. Lists every block + supplier +
// skill, one row each: name + origin badge (builtin/managed/owner) + owner-enable toggle
// (builtin can be disabled but not deleted, P.7) + seam dependency status + delete entry
// for owner-origin rows only (P.6). Follows the supplier card's visual language (crosshair +
// mono kicker).

'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { HelpTip } from '@/components/admin/HelpTip';
import { HoldSkeleton, ListPane } from '@/components/admin/ListPane';
import { BlockConfigForm } from '@/components/admin/sections/suppliers/BlockConfigForm';
import { Toggle } from '@/components/atoms/Toggle';
import {
  useBlocks, useConfigurableBlocks, dependencyHint, blockLabel,
  type BlockRow, type BlocksHook,
} from '@/lib/admin/use-blocks';
import { useBlockGraph } from '@/lib/admin/use-block-graph';
import { useAction } from '@/lib/ui/use-action';
import { useReportError } from '@/lib/ui/use-report-error';

// RowRelied —— per-block-row lookup of what relies on it (from blocks.graph). A block relied upon
// cannot be disabled — doing so would break its dependents — so its toggle locks with the reason.
type RowRelied = (id: string) => readonly string[];

export function BlocksPanel() {
  const hook = useBlocks();
  const { ensureLoaded } = hook;
  const graph = useBlockGraph();
  const graphLoad = graph.ensureLoaded;
  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);
  useEffect(() => { void graphLoad(); }, [graphLoad]);
  // A plain lookup (no useMemo — the presentation layer forbids it): find the block's graph node
  // and return what relies on it. O(rows) per call; the block set is small, so an index isn't worth it.
  const nodes = graph.nodes;
  const relied: RowRelied = (id) => nodes.find((n) => n.id === id)?.required_by ?? [];
  return (
    <section
      className="sg-panel"
      data-testid="blocks-panel"
    >
      <Header />
      <Body hook={hook} relied={relied} />
    </section>
  );
}

function Header() {
  const t = useTranslations('adminIntegrations.blockPanel');
  return (
    <div className="sg-panel">
      {/* The help mark closes the heading line, so it ends on the last column line. */}
      <AdminSectionHead aside={<>{t('kicker')}<HelpTip id="block" text={t('help.block')} label={t('help.block')} term={t('kicker')} opens="left" /></>}>
        {t('heading')}
      </AdminSectionHead>
      <p className="sg-prose">
        {t('intro')}
      </p>
    </div>
  );
}

// Body — this panel already gets the three outcomes right on its own (one of the few places
// in the product that does). It still goes through ListPane because: **doing it right by hand**
// is correct today, but nothing keeps hand-written correctness intact through the next change.
// Once the ordering lives in one place, this is down to two sentences: what to show while
// loading, and what to say when it's really empty (F-N-7).
function Body({ hook, relied }: { hook: BlocksHook; relied: RowRelied }) {
  const t = useTranslations('adminIntegrations.blockPanel');
  return (
    <ListPane
      status={hook.status}
      count={hook.rows.length}
      empty={<Msg text={t('empty')} />}
      // sm-hold: the tool list loads late; the panels after it wait, so it never pushes them down.
      skeleton={<HoldSkeleton><Msg text={t('loading')} /></HoldSkeleton>}
    >
      <BlockList hook={hook} relied={relied} />
    </ListPane>
  );
}

function Msg({ text, accent = false }: { text: string; accent?: boolean }) {
  return (
    <p className={`mono text-meta ${accent ? 'text-(--color-accent)' : 'text-(--color-muted)'}`}>
      {text}
    </p>
  );
}

// available — this panel is the "availability" plane: a block that depends on a seam
// only shows once that dependency has a connected supplier (it's only really usable then;
// delete the supplier / disconnect → hide again). Blocks with no dependency always show. The
// API still lists everything (with dependency status attached).
function available(row: BlockRow): boolean {
  return !row.dependency || row.dependency.connected;
}

function BlockList({ hook, relied }: { hook: BlocksHook; relied: RowRelied }) {
  return (
    <ul className="sg-panel sg-list">
      {hook.rows.filter(available).map((row) => (
        <BlockItem key={row.id} row={row} hook={hook} reliedBy={relied(row.id)} />
      ))}
    </ul>
  );
}

function BlockItem(
  { row, hook, reliedBy }: { row: BlockRow; hook: BlocksHook; reliedBy: readonly string[] },
) {
  const tb = useTranslations('adminIntegrations.blockPanel');
  const hint = dependencyHint(row, tb);
  const [configuring, setConfiguring] = useState(false);
  return (
    <li className="sg-row sg-rule" data-row="block"data-testid={`block-row-${row.id}`}>
      {/* The block's name and notes on six tracks; its three controls end on the last column line. */}
      <div className="sg-row is-center sg-inline-sm">
        <div className="sg-4">
          {/* P-switch: the name on the left, the switch right after it. */}
          <div className="flex items-center gap-3 min-w-0">
            <div id={nameId(row)} className="truncate font-serif text-body text-(--color-ink)">{blockLabel(row)}</div>
            <EnableToggle row={row} hook={hook} reliedBy={reliedBy} />
          </div>
          {/* Always mounted; only the text changes, so a new hint is announced. */}
          <p role="status" className="mt-1 mono text-meta text-(--color-accent)">{hint ?? ''}</p>
          <ReliedLock row={row} reliedBy={reliedBy} />
        </div>
        <div className="sg-2 flex items-center gap-2">
          <OriginBadge row={row} />
          <KindBadge row={row} />
        </div>
        <span className="sg-2 sg-end">
          <ConfigureBtn row={row} open={configuring} onToggle={() => setConfiguring((v) => !v)} />
        </span>
        <div className="sg-2 sg-end flex items-center gap-4">
          <DeleteBtn row={row} hook={hook} reliedBy={reliedBy} />
        </div>
      </div>
      {configuring && <BlockConfigForm id={row.id} onClose={() => setConfiguring(false)} />}
    </li>
  );
}

// ReliedLock —— the reason a block's Active toggle is locked: a supplier is switched by connecting it
// on its own card, and a block relied upon would break the blocks that rely on it. Shown only when
// the toggle is locked; the toggle points at it with aria-describedby (lockId).
type LockKey = 'supplierLock' | 'reliedLock';

function lockKey(row: BlockRow, reliedBy: readonly string[]): LockKey | null {
  const order: readonly [boolean, LockKey][] = [[row.kind === 'supplier', 'supplierLock'], [reliedBy.length > 0, 'reliedLock']];
  return order.find(([on]) => on)?.[1] ?? null;
}

const lockId = (row: BlockRow): string => `block-lock-${row.id}`;
// The visible name line; the enable switch is named by it (aria-labelledby).
const nameId = (row: BlockRow): string => `block-name-${row.id}`;

const LOCK_TESTID: Record<LockKey, string> = { supplierLock: 'block-supplier-lock-', reliedLock: 'block-relied-lock-' };

function ReliedLock({ row, reliedBy }: { row: BlockRow; reliedBy: readonly string[] }) {
  const t = useTranslations('adminIntegrations.blockPanel');
  const key = lockKey(row, reliedBy);
  return key === null ? null : (
    <p id={lockId(row)} data-testid={`${LOCK_TESTID[key]}${row.id}`} className="mt-1 mono text-meta text-(--color-muted)">
      {t(key, { who: reliedBy.join(', ') })}
    </p>
  );
}

// ConfigureBtn — opens the block's own settings.
//
// Offered only on a block that declares settings. Which blocks those are is the backend's answer
// (GET /blocks/config), not a frontend list, so a block that gains a field gains the button with
// no frontend change. A block with no settings has no button: opening one showed the raw "no such
// configurable block" error over an empty panel.
function ConfigureBtn(
  { row, open, onToggle }: { row: BlockRow; open: boolean; onToggle: () => void },
) {
  const t = useTranslations('adminIntegrations.blocks');
  const configurable = useConfigurableBlocks();
  return configurable.includes(row.id)
    ? (
      <button
        type="button"
        data-testid="block-configure"
        aria-expanded={open}
        onClick={onToggle}
        aria-label={`${t('settings')} ${blockLabel(row)}`}
        className="sm-hit inline-flex items-center mono text-meta shrink-0 text-(--color-muted) hover:text-(--color-ink)"
      >
        <span className="sm-g-more">{t('settings')}</span>
      </button>
    )
    : <span className="shrink-0" aria-hidden />;
}

const BADGE_BASE =
  'inline-flex items-center px-2 border rounded-sm mono ' +
  'text-meta tracking-[0.04em] lowercase';

function OriginBadge({ row }: { row: BlockRow }) {
  const tone =
    row.origin === 'owner'
      ? 'text-(--color-ink) border-(--color-ink)/50'
      : 'text-(--color-muted) border-(--color-rule)';
  return <span className={`${BADGE_BASE} ${tone}`} data-testid={`origin-${row.id}`}>{row.origin}</span>;
}

function KindBadge({ row }: { row: BlockRow }) {
  return row.kind === 'block'
    ? null
    : <span className={`${BADGE_BASE} text-(--color-muted) border-(--color-rule)`}>{row.kind}</span>;
}

// A supplier row's `enabled` reflects connection state and can't be toggled by hand (connect /
// disconnect happens on that supplier's own card), so it renders locked.
function EnableToggle(
  { row, hook, reliedBy }: { row: BlockRow; hook: BlocksHook; reliedBy: readonly string[] },
) {
  const report = useReportError();
  // Locked for a supplier (connect/disconnect happens on its card) OR when something relies on this
  // block — disabling a relied-upon block would break its dependents (the relied-lock). ReliedLock
  // shows the reason under the name, and the switch names it with aria-describedby.
  const locked = lockKey(row, reliedBy) !== null;
  // Pessimistic toggle: store-driven (no optimistic mutate), only moves once the server
  // confirms. Never swallow a failure (the old `void` swallowed it → a "disabled" block
  // could still be live, a safety hole); no success toast either — the toggle moving is
  // already the feedback.
  return (
    <Toggle
      on={row.enabled}
      disabled={locked}
      describedBy={locked ? lockId(row) : undefined}
      // Row-scoped rather than id-suffixed: the row already carries the id, and a
      // block id with a dot in it (`corpus.retrieval`) reads badly concatenated into
      // a testid. Nothing depended on the old spelling.
      testid="block-enabled-toggle"
      labelledBy={nameId(row)}
      onToggle={() => hook.setEnabled(row.id, !row.enabled).catch(report)}
    />
  );
}

function DeleteBtn(
  { row, hook, reliedBy }: { row: BlockRow; hook: BlocksHook; reliedBy: readonly string[] },
) {
  const run = useAction();
  const tc = useTranslations('adminIntegrations.blockPanel');
  // Delete drops the block's schema irreversibly → it asks in place first. While something relies
  // on the block it is not offered at all (the backend refuses it too); ReliedLock, visible under
  // the name, already says why — the reason used to hide in a hover title on a greyed ✕.
  return row.deletable && reliedBy.length === 0
    ? (
      <ConfirmDelete
        label={tc('removeTitle')} name={blockLabel(row)} testId={`delete-${row.id}`}
        onConfirm={() => run(() => hook.remove(row.id), { key: `block-remove:${row.id}`, success: tc('removedToast') })}
        className="shrink-0"
      />
    )
    : <span className="shrink-0" aria-hidden />;
}
