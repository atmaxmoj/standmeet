// SandboxPanel — #147 admin panel for the MCP sandbox: lists active per-session
// workspaces + a one-click sweep of expired ones. Backend is sandboxws.Manager +
// cron sweep (#148); this is the owner-authed admin surface. Data via
// /api/admin/sandbox/*. Sweep is an owner-triggered cleanup (on-demand, outside cron).

'use client';

import { useCallback, useId } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane } from '@/components/admin/ListPane';
import { useSandbox, type SandboxWorkspace } from '@/lib/admin/use-sandbox';
import type { ResourceStatus } from '@/lib/state/status';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

const SUB = 'col-span-full grid grid-cols-subgrid';
// The table's two columns in whole page tracks: the workspace id, then its age ending on the last column.
const COL_WS = 'col-span-4 sm:col-span-10 lg:col-span-8';
const COL_AGE = 'col-span-2';

export function SandboxPanel() {
  const t = useTranslations('adminShell.sandbox');
  const sandbox = useSandbox();
  const run = useAction();
  const onSweep = useCallback(
    () => run(() => sandbox.sweep(), { key: 'sandbox-sweep', success: t('sweepDone') }),
    [run, sandbox, t],
  );
  return (
    <div className={`${SUB} mb-12`} data-testid="sandbox-panel">
      {/* Title uses AdminSectionHead (12px + vermillion bar) — the same skeleton as the
          six main sections under api·mcp. This card used to be a bare 10px mono div,
          same size as a field name, so scanning the page gave no cue "a new section
          starts here". */}
      {/* The sweep button sits at the right end of the title rule (`aside`) — it used to
          start its own flex row outside the title, so the rule only drew up to the
          button and didn't span full-width like the other five cards on this page.
          **It's disabled when there are no workspaces** (F-E-26): a button that's always
          clickable but sometimes does nothing teaches "no effect" as normal (same family
          as F-C-24's painted-on CONNECT, F-D-13's dock button visitors can't see). The
          reason isn't only on the title either — a disabled button may not even get
          hover events; the empty state below (`sandbox-empty`) already says "none right
          now, and when there will be". */}
      <AdminSectionHead
        className="col-span-full mb-4"
        aside={<SweepAside empty={sandbox.workspaces.length === 0} onSweep={onSweep} />}
      >
        {t('title', { n: sandbox.workspaces.length })}
      </AdminSectionHead>
      <WorkspaceBody rows={sandbox.workspaces} status={sandbox.status} />
    </div>
  );
}

// SweepAside —— the sweep button, and while there is nothing to sweep, the reason as visible text
// beside it (a `title` shows only on mouse hover, and a disabled button may get no hover at all).
function SweepAside({ empty, onSweep }: { empty: boolean; onSweep: () => Promise<void> }) {
  const t = useTranslations('adminShell.sandbox');
  const noteId = useId();
  const pending = usePending();
  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      {empty && <span id={noteId} className="mono text-meta text-(--color-muted)">{t('sweepNothing')}</span>}
      <button
        className="sm-pending sm-btn sm-btn-outline sm-btn-sm sm-hit" type="button"
        data-testid="sandbox-sweep" {...pending.props(onSweep)}
        disabled={empty}
        aria-describedby={empty ? noteId : undefined}
      >
        {t('sweepNow')}
      </button>
    </span>
  );
}

// WorkspaceBody — the three states go through ListPane (F-L-53).
//
// The empty state here is the most explicit in this family: its hint reads
// **"None here means none in use — not that something is broken."**
// On a GET 500, that's exactly the message shown — "not broken". So it may only
// appear once the fetch has **actually** succeeded.
function WorkspaceBody({ rows, status }: {
  rows: readonly SandboxWorkspace[]; status: ResourceStatus;
}) {
  const t = useTranslations('adminShell.sandbox');
  return (
    <ListPane
      status={status}
      count={rows.length}
      empty={
        <div className="sm-empty sm-adv-empty-flush col-span-full" data-testid="sandbox-empty">
          <div className="sm-empty-title">{t('empty')}</div>
          <p className="sm-empty-hint">{t('emptyHint')}</p>
        </div>
      }
    >
      <WorkspaceTable rows={rows} />
    </ListPane>
  );
}

function WorkspaceTable({ rows }: { rows: readonly SandboxWorkspace[] }) {
  const t = useTranslations('adminShell.sandbox');
  return (
    <table className={`${SUB} mono text-meta`} data-testid="sandbox-table">
      <caption className="sr-only">{t('title', { n: rows.length })}</caption>
      <thead className={`${SUB} text-(--color-faint)`}>
        <tr className={`${SUB} py-1`}>
          <th scope="col" className={`${COL_WS} font-normal text-left`}>{t('colWorkspace')}</th>
          <th scope="col" className={`${COL_AGE} font-normal text-right`}>{t('colAge')}</th>
        </tr>
      </thead>
      <tbody className={SUB}>
        {rows.map((w) => <WorkspaceRow key={w.id} ws={w} />)}
      </tbody>
    </table>
  );
}

function WorkspaceRow({ ws }: { ws: SandboxWorkspace }) {
  const t = useTranslations('adminShell.sandbox');
  return (
    <tr className={`${SUB} py-1 border-t border-(--color-rule)/40`}>
      <td className={`${COL_WS} min-w-0 break-all text-(--color-muted)`}>{ws.id}</td>
      <td className={`${COL_AGE} text-right text-(--color-muted) tabular-nums`}>{t('ageSecs', { n: ws.age_secs })}</td>
    </tr>
  );
}
