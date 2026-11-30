// TasksJobs —— the job list (filtered by kind + state) and the one open job's detail. Selecting a
// kind re-reads the overview too (tasksFilterStore), so the counts above describe these rows.
//
// Layout: every row is a subgrid of the section's tracks. A job row: id 1 track, kind 4, state 2,
// attempts 1, created 2 (ending on the last column). Below `lg` the same row is 1 + 5, then 2 + 2 + 2.

'use client';

import { useCallback, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane } from '@/components/admin/ListPane';
import { SelectField } from '@/components/atoms/SelectField';
import {
  tasksDetailStore, tasksFilterStore, jobDetailView, jobRowView, kindOptions, JOB_STATES,
  type Job, type JobRowView,
} from '@/lib/admin/use-tasks';
import type { ResourceStatus } from '@/lib/state/status';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';
import { useStamp } from '@/lib/ui/use-stamp';

const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';
const SUB = 'col-span-full grid grid-cols-subgrid';
const CELL = 'mono text-meta min-w-0 truncate';

export function TasksJobs({ jobs, kinds }: {
  jobs: { status: ResourceStatus; data: Job[] }; kinds: string[];
}) {
  const t = useTranslations('adminShell.tasks');
  const stamp = useStamp();
  return (
    <div className="grid grid-cols-subgrid mb-12">
      <AdminSectionHead className="col-span-full mb-4">{t('jobsHeading')}</AdminSectionHead>
      <Filters kinds={kinds} />
      <ListPane
        status={jobs.status}
        count={jobs.data.length}
        empty={<p className="col-span-full sm-no-match">{t('jobsEmpty')}</p>}
      >
        {/* A page of jobs (up to 100) scrolls in its own box, so the periodic schedule and the
            event fan-out below stay within reach. */}
        <ul className={`${SUB} list-none p-0 m-0 border-b border-(--color-rule) sm-scroll-box`} data-testid="tasks-list">
          {jobs.data.map((j) => <JobRow key={j.id} row={jobRowView(j, stamp)} />)}
        </ul>
      </ListPane>
      <JobDetail />
    </div>
  );
}

function Filters({ kinds }: { kinds: string[] }) {
  const t = useTranslations('adminShell.tasks');
  const kind = tasksFilterStore((s) => s.kind);
  const state = tasksFilterStore((s) => s.state);
  const setKind = tasksFilterStore((s) => s.setKind);
  const setState = tasksFilterStore((s) => s.setState);
  return (
    <div className={`${SUB} gap-y-4 mb-4`}>
      <label className="col-span-3 flex flex-col gap-1">
        <span className={LABEL}>{t('filterKind')}</span>
        <SelectField testid="tasks-filter-kind" mono value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">{t('all')}</option>
          {kindOptions(kinds, kind).map((k) => <option key={k} value={k}>{k}</option>)}
        </SelectField>
      </label>
      <label className="col-span-3 flex flex-col gap-1">
        <span className={LABEL}>{t('filterState')}</span>
        <SelectField testid="tasks-filter-state" mono value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">{t('all')}</option>
          {JOB_STATES.map((s) => <option key={s} value={s}>{t(`states.${s}`)}</option>)}
        </SelectField>
      </label>
    </div>
  );
}

function JobRow({ row }: { row: JobRowView }) {
  const run = useAction();
  const open = useCallback(() => run(() => tasksDetailStore.getState().openJob(row.id)), [run, row.id]);
  const pending = usePending();
  return (
    <li className={`${SUB} border-t border-(--color-rule) first:border-t-0`}>
      <button
        type="button" {...pending.props(open)}
        data-testid="tasks-row" data-kind={row.kind} data-state={row.state} data-job-id={row.id}
        className={`${SUB} sm-hit sm-pending items-baseline gap-y-1 py-2 text-left hover:bg-(--color-surface)`}
      >
        <span className={`${CELL} col-span-2 sm:col-span-1 text-(--color-faint)`}>#{row.id}</span>
        <span className={`${CELL} col-span-4 sm:col-span-5 lg:col-span-4 text-(--color-ink)`}>{row.kind}</span>
        <span className={`${CELL} col-span-2 text-(--color-ink)`}>{row.state}</span>
        <span className={`${CELL} col-span-2 lg:col-span-1 text-(--color-muted)`}>{row.attempts}</span>
        <span className={`${CELL} col-span-2 text-(--color-muted) justify-self-end`}>{row.created}</span>
      </button>
    </li>
  );
}

function JobDetail() {
  const job = tasksDetailStore((s) => s.job);
  return job === null ? null : <JobDetailCard job={job} />;
}

function JobDetailCard({ job }: { job: Job }) {
  const t = useTranslations('adminShell.tasks');
  const run = useAction();
  const v = jobDetailView(job, useStamp());
  const act = useCallback(
    (verb: 'retry' | 'cancel') => run(() => tasksDetailStore.getState().act(verb), { key: `job-${verb}` }),
    [run],
  );
  const retrying = usePending();
  const cancelling = usePending();
  return (
    <div data-testid="task-detail" data-job-id={job.id} className={`${SUB} gap-y-2 items-baseline mt-6 pt-4 border-t border-(--color-ink)`}>
      <span className="col-span-full lg:col-span-4 mono text-small text-(--color-ink) min-w-0 truncate">#{job.id} · {job.kind}</span>
      <Field label={t('detailState')}><span data-testid="task-state">{v.state}</span></Field>
      <Field label={t('detailAttempts')}>{v.attempts}</Field>
      <Field label={t('detailNextRun')}><span data-testid="task-next-retry">{v.nextRun}</span></Field>
      <span className="col-span-full flex items-baseline gap-4">
        <button type="button" data-testid="task-retry" {...retrying.props(() => act('retry'))} className="sm-pending sm-btn sm-btn-outline sm-btn-sm">
          {t('retry')}
        </button>
        <button type="button" data-testid="task-cancel" {...cancelling.props(() => act('cancel'))} className="sm-pending sm-btn sm-btn-ghost sm-btn-sm">
          {t('cancel')}
        </button>
      </span>
      <div className={`col-span-full mt-2 ${LABEL}`}>{t('detailArgs')}</div>
      <pre className="col-span-full mono text-meta text-(--color-ink) whitespace-pre-wrap break-all">{v.args}</pre>
      <div className={`col-span-full mt-2 ${LABEL}`}>{t('detailErrors')}</div>
      <ol className={`${SUB} gap-y-2 list-none p-0 m-0`}>
        {v.errors.map((e) => (
          <li key={e.key} data-testid="task-attempt-error" className={`${SUB} items-baseline`}>
            <span className="col-span-full lg:col-span-3 mono text-meta text-(--color-faint)">{t('attemptN', { n: e.attempt })} · {e.at}</span>
            <span className="col-span-full lg:col-span-7 mono text-meta text-(--color-accent) break-words">{e.error}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// A detail field: its label stacked over its value, so both start on the field's column line.
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="col-span-2 flex flex-col gap-1 min-w-0">
      <span className={LABEL}>{label}</span>
      <span className="mono text-meta text-(--color-ink)">{children}</span>
    </span>
  );
}
