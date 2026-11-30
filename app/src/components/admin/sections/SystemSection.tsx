// SystemSection —— /admin/system. #101 wires up the real system-info backend: deployment
// (version/uptime), resources (host disk/mem/load + go runtime), and health checks all go
// through real values + a real ping from GET /api/admin/system.
// The background jobs table hits the real GET /api/admin/stats/jobs (Monitor): only lists cron
// jobs actually running.
//
// Layout: one column of blocks, each a subgrid of the section's tracks (columns 3–12) under its
// heading. No boxes: a box's padding would start its words off the column line. Tables keep their
// table elements (tests count `tr`) but are laid out as subgrid rows, so a column of the table is a
// whole number of page tracks.

'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane } from '@/components/admin/ListPane';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { InferenceUsagePanel } from '@/components/admin/sections/system/InferenceUsagePanel';
import { InstanceSettingsPanel } from '@/components/admin/sections/system/InstanceSettingsPanel';
import { SandboxPanel } from '@/components/admin/sections/system/SandboxPanel';
import { SessionsPanel } from '@/components/admin/sections/system/SessionsPanel';
import { UpgradePanel } from '@/components/admin/sections/system/UpgradePanel';
import { useScheduledJobs, jobRowViews, parseSchedule } from '@/lib/admin/use-jobs';
import {
  useSystemInfo, deployView, healthList, resourceStats, clusterRows,
  type SystemInfo, type ClusterRowView, type ResourceStatView,
} from '@/lib/admin/use-system-info';
import type { ResourceStatus } from '@/lib/state/status';
import { useStamp } from '@/lib/ui/use-stamp';

const SUB = 'col-span-full grid grid-cols-subgrid';
const BLOCK = `${SUB} mb-12`;
const HEAD = 'col-span-full mb-4';
const ROW = `${SUB} items-baseline gap-y-1 py-2 border-b border-(--color-rule)`;

export function SystemSection() {
  const t = useTranslations('adminShell.system');
  const { info, status } = useSystemInfo();
  return (
    <div>
      {/* The button that was in the top bar moved into UpgradePanel — it originally had no
          onClick, wasn't wired to anything, and there also needs to be room next to it to say
          the outcome (did the upgrade happen or not), which the top bar's slot couldn't fit. */}
      <SectionHeader kicker={t('kickerRuntime')} slug="system" />
      <UpgradePanel />
      <InstanceSettingsPanel />
      <DeploymentBlock info={info} />
      <ResourcesBlock info={info} />
      <ClusterBlock info={info} status={status} />
      <SessionsPanel />
      <JobsTable />
      <HealthChecks info={info} />
      <InferenceUsagePanel />
      <SandboxPanel />
    </div>
  );
}

function DeploymentBlock({ info }: { info: SystemInfo | null }) {
  const t = useTranslations('adminShell.system');
  const d = deployView(info);
  return (
    <div className={BLOCK} data-testid="system-terminal">
      <AdminSectionHead className={HEAD}>{t('deployment')}</AdminSectionHead>
      <div className={`${SUB} gap-y-1 mono text-meta text-(--color-muted)`}>
        <div className="col-span-full"><span className="text-(--color-ink)">$</span> {t('statusCmd')}</div>
        <DeployLine glyph={t('treeBranch')} label={t('version')}><span data-testid="system-version">{d.version}</span></DeployLine>
        <DeployLine glyph={t('treeBranch')} label={t('cpus')}>{d.cpus}</DeployLine>
        <DeployLine glyph={t('treeBranch')} label={t('publicIp')}><span data-testid="system-public-ip">{d.ip}</span></DeployLine>
        <DeployLine glyph={t('treeBranch')} label={t('uptime')}><span data-testid="system-uptime">{d.uptime}</span></DeployLine>
        <DeployLine glyph={t('treeLast')} label={t('migrations')}>{t('migrationsPending')}</DeployLine>
        <div className="col-span-full mt-2"><span className="text-(--color-ink)">$</span> {t('ready')}_</div>
      </div>
    </div>
  );
}

// One line of the status tree: the branch glyph and the name on one column line, the value on the next.
function DeployLine({ glyph, label, children }: { glyph: string; label: string; children: ReactNode }) {
  return (
    <div className={SUB}>
      <div className="col-span-3 lg:col-span-2"><span className="text-(--color-faint)">{glyph}</span> {label}</div>
      <div className="col-span-3 sm:col-span-9 lg:col-span-8 text-(--color-ink) min-w-0 break-words">{children}</div>
    </div>
  );
}

function ResourcesBlock({ info }: { info: SystemInfo | null }) {
  const t = useTranslations('adminShell.system');
  const stats = resourceStats(info);
  return (
    <div className={BLOCK} data-testid="system-resources">
      <AdminSectionHead className={HEAD}>{t('resources')}</AdminSectionHead>
      {stats.map((s) => <ResourceStat key={s.labelKey} s={s} />)}
    </div>
  );
}

function ResourceStat({ s }: { s: ResourceStatView }) {
  const t = useTranslations('adminShell.system');
  const sub = s.subKey === 'pctUsed' ? t('res.pctUsed', { pct: s.pct ?? '' }) : t(`res.${s.subKey}`);
  return (
    <div className="col-span-3 lg:col-span-2 flex flex-col gap-1 pb-4">
      <div className="sm-smallcaps">{t(`res.${s.labelKey}`)}</div>
      <div className="font-serif text-(--color-ink) text-title tabular-nums">{s.value}</div>
      <div className="mono text-meta text-(--color-muted) tracking-[0.06em]">{sub}</div>
    </div>
  );
}

// ClusterBlock — this instance's own services, one row per container (CPU + memory), each read
// from its OWN cgroup (no docker socket). Goes through ListPane so a genuinely empty cluster (no
// cgroup readable → an honest "no cluster data") is never confused with "still loading" or "the
// fetch failed" (F-L-53).
function ClusterBlock({ info, status }: { info: SystemInfo | null; status: ResourceStatus }) {
  const t = useTranslations('adminShell.system');
  const rows = clusterRows(info);
  return (
    <div className={BLOCK} data-testid="system-cluster" data-status={status}>
      <AdminSectionHead className={HEAD}>{t('cluster')}</AdminSectionHead>
      <ListPane
        status={status}
        count={rows.length}
        empty={
          <div className="col-span-full mono text-meta text-(--color-faint)" data-testid="system-cluster-empty">
            {t('clusterEmpty')}
          </div>
        }
      >
        <ClusterList rows={rows} />
      </ListPane>
    </div>
  );
}

function ClusterList({ rows }: { rows: ClusterRowView[] }) {
  return (
    <div className={SUB}>
      {rows.map((r) => (
        <ClusterRow key={r.name} name={r.name} usage={r.usage} />
      ))}
    </div>
  );
}

function ClusterRow({ name, usage }: { name: string; usage: string }) {
  return (
    <div className={ROW} data-testid={`cluster-row-${name}`}>
      <span className="col-span-full sm:col-span-4 font-serif text-small text-(--color-ink)">{name}</span>
      <span className="col-span-full sm:col-span-8 lg:col-span-6 mono text-meta tabular-nums text-(--color-muted)">{usage}</span>
    </div>
  );
}

const JOB_COL = {
  name: 'col-span-full sm:col-span-6 lg:col-span-4',
  cell: 'col-span-2',
};
const TH = 'text-left font-normal';

function JobsTable() {
  const t = useTranslations('adminShell.system');
  const { jobs } = useScheduledJobs();
  const rows = jobRowViews(jobs, useStamp());
  return (
    <div className={BLOCK} data-testid="system-jobs">
      <AdminSectionHead className={HEAD}>{t('backgroundJobs')}</AdminSectionHead>
      <table className={SUB}>
        <caption className="sr-only">{t('backgroundJobs')}</caption>
        <thead className={SUB}>
          <tr className={`${ROW} mono text-meta tracking-[0.14em] uppercase text-(--color-muted)`}>
            <th scope="col" className={`${TH} ${JOB_COL.name}`}>{t('colJob')}</th>
            <th scope="col" className={`${TH} ${JOB_COL.cell}`}>{t('colSchedule')}</th>
            <th scope="col" className={`${TH} ${JOB_COL.cell}`}>{t('colLast')}</th>
            <th scope="col" className={`${TH} ${JOB_COL.cell}`}>{t('colStatus')}</th>
          </tr>
        </thead>
        <tbody className={SUB}>
          {rows.map((j) => (
            <JobRow key={j.name} name={j.name} schedule={j.schedule} last={j.last} status={j.status} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

// SCHED_KEY —— schedule unit → its "every {n}…" message key (adminShell.system).
const SCHED_KEY = { s: 'everySec', m: 'everyMin', h: 'everyHour' } as const;

function ScheduleText({ schedule }: { schedule: string }) {
  const t = useTranslations('adminShell.system');
  const p = parseSchedule(schedule);
  return <>{p ? t(SCHED_KEY[p.unit], { n: p.n }) : schedule}</>;
}

function JobRow({ name, schedule, last, status }: { name: string; schedule: string; last: string; status: string }) {
  const t = useTranslations('adminShell.system');
  const tone = status === 'ok' ? 'text-(--color-ink)' : 'text-(--color-amber)';
  return (
    <tr className={`${ROW} hover:bg-(--color-surface)/30`}>
      <td className={`${JOB_COL.name} font-serif text-body`}>{name || t('noJobs')}</td>
      <td className={`${JOB_COL.cell} mono text-meta tabular-nums text-(--color-muted)`}><ScheduleText schedule={schedule} /></td>
      <td className={`${JOB_COL.cell} mono text-meta tabular-nums text-(--color-muted)`}>{last}</td>
      <td className={`${JOB_COL.cell} mono text-meta tracking-[0.14em] uppercase ${tone}`}>{t('statusDot')} {status}</td>
    </tr>
  );
}

function HealthChecks({ info }: { info: SystemInfo | null }) {
  const t = useTranslations('adminShell.system');
  return (
    <div className={BLOCK} data-testid="system-health">
      <AdminSectionHead className={HEAD}>{t('healthChecks')}</AdminSectionHead>
      {healthList(info).map((c) => (
        <HealthRow key={c.name} name={c.name} status={c.ok ? 'ok' : 'down'}
          detail={c.detailKey ? t(c.detailKey) : c.detail} />
      ))}
    </div>
  );
}

function healthTone(status: string): { dot: string; text: string } {
  return status === 'ok'
    ? { dot: 'bg-(--color-ink)', text: 'text-(--color-ink)' }
    : { dot: 'bg-(--color-amber)', text: 'text-(--color-amber)' };
}

function HealthRow({ name, status, detail }: { name: string; status: string; detail: string }) {
  const tone = healthTone(status);
  return (
    // health-row-<name> —— the whole row for one dependency (name + description + status). Name
    // and description are two separate divs, so searching by innerText line only gets the name;
    // what the guard needs to check is exactly **the sentence in the description** (F-S-3).
    // The dot hangs in the gutter, so the name starts on the column line.
    <div data-testid={`health-row-${name}`} className={`${ROW} relative`}>
      <span data-testid="health-dot" className={`absolute -left-3 top-4 w-1.5 h-1.5 rounded-full ${tone.dot}`} />
      <div className="col-span-full sm:col-span-4 lg:col-span-3 font-serif text-body text-(--color-ink)">{name}</div>
      <div className="col-span-full sm:col-span-6 lg:col-span-5 mono text-meta text-(--color-muted)">{detail}</div>
      <span className={`col-span-full sm:col-span-2 sm:justify-self-end mono text-meta tracking-[0.14em] uppercase ${tone.text}`}>{status}</span>
    </div>
  );
}
