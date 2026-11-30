// TasksPeriodic —— the periodic schedule: each job's cadence, last + next run, last result, a
// Run-now button, and its recent-run history (UTC minute stamps, for a copyable audit trail).
//
// Layout: a schedule is a subgrid row under a hairline: name 3 tracks, cadence 1, last run 2,
// next run 2, the Run-now button ending on the last column. Result and history sit under the name.

'use client';

import { useCallback } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane } from '@/components/admin/ListPane';
import {
  tasksDetailStore, periodicView, type Periodic, type PeriodicView,
} from '@/lib/admin/use-tasks';
import type { ResourceStatus } from '@/lib/state/status';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';
import { useStamp } from '@/lib/ui/use-stamp';

const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';
const SUB = 'col-span-full grid grid-cols-subgrid';

export function TasksPeriodic({ periodic }: { periodic: { status: ResourceStatus; data: Periodic[] } }) {
  const t = useTranslations('adminShell.tasks');
  const stamp = useStamp();
  return (
    <div className="grid grid-cols-subgrid mb-12">
      <AdminSectionHead className="col-span-full mb-4">{t('periodicHeading')}</AdminSectionHead>
      <ListPane
        status={periodic.status}
        count={periodic.data.length}
        empty={<p className="col-span-full text-(--color-muted) font-serif text-body">{t('periodicEmpty')}</p>}
      >
        <ul className={`${SUB} list-none p-0 m-0 border-b border-(--color-rule)`}>
          {periodic.data.map((p) => <PeriodicRow key={p.name} v={periodicView(p, stamp)} />)}
        </ul>
      </ListPane>
    </div>
  );
}

function PeriodicRow({ v }: { v: PeriodicView }) {
  const t = useTranslations('adminShell.tasks');
  const run = useAction();
  const runNow = useCallback(
    () => run(() => tasksDetailStore.getState().runPeriodic(v.name), { key: `periodic-run:${v.name}`, success: t('runNowQueued') }),
    [run, v.name, t],
  );
  const pending = usePending();
  return (
    <li data-testid="periodic-row" data-name={v.name} className={`${SUB} items-baseline gap-y-2 py-4 border-t border-(--color-rule) first:border-t-0`}>
      <span className="col-span-4 sm:col-span-9 lg:col-span-3 mono text-small text-(--color-ink) min-w-0 truncate">{v.name}</span>
      <span className="col-span-2 sm:col-span-3 lg:col-span-1 mono text-meta text-(--color-faint)">{t('every', { d: v.every })}</span>
      <span className="col-span-3 sm:col-span-4 lg:col-span-2 flex flex-col gap-1 min-w-0">
        <span className={LABEL}>{t('lastRun')}</span>
        <span data-testid="periodic-last-run" data-at={v.lastAt} className="mono text-meta text-(--color-ink)">
          {v.lastRun}
        </span>
      </span>
      <span className="col-span-3 sm:col-span-4 lg:col-span-2 flex flex-col gap-1 min-w-0">
        <span className={LABEL}>{t('nextRun')}</span>
        <span data-testid="periodic-next-run" className="mono text-meta text-(--color-ink)">{v.nextRun}</span>
      </span>
      <button type="button" data-testid="periodic-run-now" {...pending.props(runNow)} className="sm-pending sm-btn sm-btn-outline sm-btn-sm col-span-full sm:col-span-4 lg:col-span-2 justify-self-start sm:justify-self-end">
        {t('runNow')}
      </button>
      <Result v={v} />
      <div className={`col-span-full ${LABEL}`}>{t('history')}</div>
      <ol data-testid="periodic-history" className={`${SUB} gap-y-1 list-none p-0 m-0`}>
        {v.recent.map((r) => (
          <li key={r.iso} className="col-span-3 lg:col-span-2 mono text-meta text-(--color-muted)">
            <time dateTime={r.iso}>{r.text}</time>
          </li>
        ))}
      </ol>
    </li>
  );
}

const RESULT_TONE: Record<string, string> = { true: 'text-(--color-accent)', false: 'text-(--color-muted)' };

function Result({ v }: { v: PeriodicView }) {
  return (
    <p className={`col-span-full mono text-meta break-words ${RESULT_TONE[String(v.failed)]}`}>
      {v.result}
    </p>
  );
}
