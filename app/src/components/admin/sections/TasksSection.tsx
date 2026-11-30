// TasksSection —— /admin/tasks. The background-work panel: what the job queue holds, which jobs
// failed and why, what the periodic schedule last did, and which events fanned out where
// (docs/design/event-bus-outbox-webhooks.md, *Admin "Tasks" panel*).
//
// One page, read top to bottom: alerts, counts, the job list (+ one job's detail), the periodic
// schedule, the event stream. Every display decision is made in use-tasks; this file places strings.
//
// Layout: the root is the section's subgrid (columns 3–12). Counts take two tracks each; every list
// row is a subgrid, so the same field starts on the same column line in every row.

'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { LoadSlot } from '@/components/admin/ListPane';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { TasksEvents } from '@/components/admin/sections/tasks/TasksEvents';
import { TasksJobs } from '@/components/admin/sections/tasks/TasksJobs';
import { TasksPeriodic } from '@/components/admin/sections/tasks/TasksPeriodic';
import {
  useTasks, activeAlerts, openJobParam, countText, durationText, JOB_STATES,
  type JobState, type TasksOverview,
} from '@/lib/admin/use-tasks';
import { useEffectErrorToast } from '@/lib/ui/toast';

export function TasksSection() {
  const t = useTranslations('adminShell.tasks');
  const hook = useTasks(openJobParam(useSearchParams().get('job')));
  useEffectErrorToast(hook.error);
  return (
    <div>
      <SectionHeader kicker={t('kicker')} slug="tasks" />
      <p className="font-serif text-body text-(--color-muted) mb-8 lg:col-span-7">
        {t('intro')}
      </p>
      {hook.overview && <Overview overview={hook.overview} />}
      <LoadSlot pending={hook.overviewFirstLoad} failed={hook.overviewFailed} />
      <TasksJobs jobs={hook.jobs} kinds={hook.kinds} />
      <TasksPeriodic periodic={hook.periodic} />
      <TasksEvents events={hook.events} />
    </div>
  );
}

// Overview —— rendered only once loaded (the hook gives null before that).
function Overview({ overview }: { overview: TasksOverview }) {
  const t = useTranslations('adminShell.tasks');
  return (
    <div data-testid="tasks-overview" className="grid grid-cols-subgrid mb-12">
      {activeAlerts(overview.alerts).map((code) => (
        <p
          key={code} data-testid="tasks-alert" data-alert={code}
          className="col-span-full font-serif italic text-(--color-accent) text-small mb-2"
        >
          {t(`alerts.${code}`)}
        </p>
      ))}
      {JOB_STATES.map((s) => <Count key={s} state={s} value={countText(overview, s)} />)}
      <Stat label={t('oldestPending')} testid="tasks-oldest-pending">
        {durationText(overview.jobs.oldest_pending_age_ns)}
      </Stat>
    </div>
  );
}

function Count({ state, value }: { state: JobState; value: string }) {
  const t = useTranslations('adminShell.tasks');
  return <Stat label={t(`states.${state}`)} testid={`tasks-count-${state}`}>{value}</Stat>;
}

function Stat({ label, testid, children }: { label: string; testid: string; children: string }) {
  return (
    <div className="col-span-3 lg:col-span-2 border-t border-(--color-rule) py-4">
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{label}</div>
      <div data-testid={testid} className="font-serif text-display mt-2 text-(--color-ink)">
        {children}
      </div>
    </div>
  );
}
