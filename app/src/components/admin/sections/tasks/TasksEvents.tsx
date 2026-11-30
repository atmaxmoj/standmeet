// TasksEvents —— the event stream, newest first. Clicking an event opens which subscribers it
// fanned out to, each with its job's state.
//
// Layout: an event row is a subgrid: type 3 tracks, subject 3, status 2, when 2 (ending on the last
// column). Below `lg`: type 6 + subject 6, then status and when.

'use client';

import { useCallback } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane } from '@/components/admin/ListPane';
import {
  tasksDetailStore, eventRowView, type EventDetail, type EventRowView, type TaskEvent,
} from '@/lib/admin/use-tasks';
import type { ResourceStatus } from '@/lib/state/status';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';
import { useStamp } from '@/lib/ui/use-stamp';

const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';
const SUB = 'col-span-full grid grid-cols-subgrid';
const CELL = 'mono text-meta min-w-0 truncate';

export function TasksEvents({ events }: { events: { status: ResourceStatus; data: TaskEvent[] } }) {
  const t = useTranslations('adminShell.tasks');
  const stamp = useStamp();
  return (
    <div className="grid grid-cols-subgrid mb-12">
      <AdminSectionHead className="col-span-full mb-4">{t('eventsHeading')}</AdminSectionHead>
      <ListPane
        status={events.status}
        count={events.data.length}
        empty={<p className="col-span-full text-(--color-muted) font-serif text-body">{t('eventsEmpty')}</p>}
      >
        <ul className={`${SUB} list-none p-0 m-0 border-b border-(--color-rule)`}>
          {events.data.map((e) => <EventRow key={String(e.id)} row={eventRowView(e, stamp)} />)}
        </ul>
      </ListPane>
      <EventDetailPane />
    </div>
  );
}

function EventRow({ row }: { row: EventRowView }) {
  const t = useTranslations('adminShell.tasks');
  const run = useAction();
  const open = useCallback(() => run(() => tasksDetailStore.getState().openEvent(row.id)), [run, row.id]);
  const pending = usePending();
  return (
    <li className={`${SUB} border-t border-(--color-rule) first:border-t-0`}>
      <button
        type="button" {...pending.props(open)}
        data-testid="event-row" data-type={row.type} data-subject={row.subject} data-event-id={row.id}
        className={`${SUB} sm-hit sm-pending items-baseline gap-y-1 py-2 text-left hover:bg-(--color-surface)`}
      >
        <span className={`${CELL} col-span-full sm:col-span-6 lg:col-span-3 text-(--color-ink)`}>{row.type}</span>
        <span className={`${CELL} col-span-full sm:col-span-6 lg:col-span-3 text-(--color-ink)`}>{row.subject}</span>
        <span className={`${CELL} col-span-3 sm:col-span-6 lg:col-span-2 text-(--color-muted)`}>{t(`eventStatus.${row.status}`)}</span>
        <span className={`${CELL} col-span-3 sm:col-span-6 lg:col-span-2 text-(--color-muted) justify-self-end`}>{row.when}</span>
      </button>
    </li>
  );
}

function EventDetailPane() {
  const detail = tasksDetailStore((s) => s.event);
  return detail === null ? null : <EventDetailCard detail={detail} />;
}

// RequeueButton —— only a poisoned event (one the relay gave up on) can be put back in line.
function RequeueButton({ poisoned }: { poisoned: boolean }) {
  const t = useTranslations('adminShell.tasks');
  const run = useAction();
  const requeue = useCallback(() => run(() => tasksDetailStore.getState().requeueEvent(), { key: 'event-requeue' }), [run]);
  const pending = usePending();
  return !poisoned ? null : (
    <button
      type="button" {...pending.props(requeue)} data-testid="event-requeue"
      className="sm-hit sm-pending inline-flex items-center col-span-full justify-self-start mono text-meta uppercase tracking-[0.14em] text-(--color-ink) underline underline-offset-4 hover:decoration-2"
    >
      {t('requeue')}
    </button>
  );
}

function EventDetailCard({ detail }: { detail: EventDetail }) {
  const t = useTranslations('adminShell.tasks');
  return (
    <div data-testid="event-detail" className={`${SUB} gap-y-2 mt-6 pt-4 border-t border-(--color-ink)`}>
      <div className="col-span-full mono text-small text-(--color-ink)">
        {detail.event.type} · {detail.event.subject}
      </div>
      <p className="col-span-full mono text-meta text-(--color-accent) break-words">{detail.event.last_error ?? ''}</p>
      <RequeueButton poisoned={detail.event.poisoned === true} />
      <pre className="col-span-full mono text-meta text-(--color-ink) whitespace-pre-wrap break-all">
        {JSON.stringify(detail.event.data ?? {}, null, 2)}
      </pre>
      <div className={`col-span-full mt-2 ${LABEL}`}>{t('fanoutHeading')}</div>
      <ul className={`${SUB} gap-y-1 list-none p-0 m-0`}>
        {detail.fanout.map((f) => (
          <li
            key={`${f.subscriber}-${f.job_id}`}
            data-testid="event-fanout" data-subscriber={f.subscriber} data-state={f.state}
            className={`${SUB} items-baseline mono text-meta`}
          >
            <span className="col-span-3 lg:col-span-4 min-w-0 truncate text-(--color-ink)">{f.subscriber}</span>
            <span className="col-span-1 text-(--color-faint)">#{f.job_id}</span>
            <span className="col-span-2 text-(--color-ink)">{f.state}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
