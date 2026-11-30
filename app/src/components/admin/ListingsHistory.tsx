// ListingsHistory —— /admin/listings' history view (job-loop roadmap 8.3.b): every posting the
// boards or Job Scout showed, under the day it was first seen; opening one shows what the owner's AI
// noted on it (reason, deductions, interview reports).
//
// Window columns: title 3–7, company 8–9, status · score 10–12. An opened row's notes run 3–9.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { ListPane } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import {
  assessmentLines, useJobHistory, type DayGroup, type SeenRow,
} from '@/lib/admin/use-job-history';
import { useStamp } from '@/lib/ui/use-stamp';

const SUB = 'col-span-full grid grid-cols-subgrid';

export function ListingsHistory() {
  const t = useTranslations('adminJobs');
  const hook = useJobHistory();
  // ListPane: a failed read says "could not load" in a live region, never "nothing seen yet".
  const empty = <p className="mono text-meta text-(--color-muted)">{t('listings.historyEmpty')}</p>;
  return (
    <div data-testid="listings-history" className="gap-y-6">
      <ListPane status={hook.page.status} count={hook.days.length} empty={empty} skeleton={<ListSkeleton count={3} />}>
        {hook.days.map((g) => <Day key={g.day} group={g} />)}
      </ListPane>
      <LoadMore page={hook.page} testid="listings-history-more" />
    </div>
  );
}

function Day({ group }: { group: DayGroup }) {
  const stamp = useStamp();
  return (
    <section className={SUB} data-testid={`listings-history-day-${group.day}`}>
      <div className="col-span-full sm-smallcaps mb-2">{stamp.day(group.day)}</div>
      <ul className={`${SUB} list-none p-0 m-0`}>
        {group.rows.map((r) => <Row key={r.id} row={r} />)}
      </ul>
    </section>
  );
}

function Row({ row }: { row: SeenRow }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`${SUB} list-none border-t border-(--color-rule)`}>
      <button
        type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        data-testid={`history-row-${row.id}`}
        className={`${SUB} sm-hit gap-y-1 items-baseline text-left py-3`}
      >
        <span className="col-span-full lg:col-span-5 font-serif text-body text-(--color-ink)"><span className="sm-g-more">{row.title}</span></span>
        <span className="col-span-full lg:col-span-2 font-serif italic text-small text-(--color-muted)">{row.company}</span>
        <span className="col-span-full lg:col-span-3 mono text-meta uppercase tracking-[0.12em] text-(--color-muted)">
          {row.status}{row.score === undefined ? '' : ` · ${row.score}`}
        </span>
      </button>
      {open && <Detail row={row} />}
    </li>
  );
}

function Detail({ row }: { row: SeenRow }) {
  const t = useTranslations('adminJobs');
  const lines = assessmentLines(row);
  return (
    <div className="col-span-full lg:col-span-7 flex flex-col gap-2 pb-3" data-testid={`history-detail-${row.id}`}>
      <a href={row.url} target="_blank" rel="noreferrer" className="sm-hit inline-flex items-center mono text-meta text-(--color-ink) underline underline-offset-4 break-all">
        <span className="sm-g-out">{row.url}</span>
      </a>
      <ul className="flex flex-col gap-1 list-none p-0 m-0">
        {lines.map((l) => <li key={l} className="font-serif text-small text-(--color-ink)">{l}</li>)}
      </ul>
      <p className="mono text-meta text-(--color-faint)">
        {lines.length === 0 ? t('listings.historyNoNotes') : ''}
      </p>
    </div>
  );
}
