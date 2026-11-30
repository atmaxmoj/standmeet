// JobsFlow —— the "next" line at the top of every job-search screen: the one next thing to do here,
// computed by each screen from what it already shows. The five screens are one path (where jobs
// come from → today's jobs → drafts → sent → interview help); the sidebar already lists those five
// steps and marks the current one, so this line does not repeat them.
//
// Layout: one row on the window grid's content columns: its label on column 3, its sentence from
// column 5, the link (if any) ending on the last column.

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { AdminSlug } from '@/lib/admin/nav';

// Next —— the one thing to do on this screen: a sentence, and the place it leads (none when the
// control is already on this screen, right under this line).
export interface Next { text: string; href?: string; cta?: string }

// step —— kept so each screen still says which step it is (it names the testid's screen).
export function JobsFlow({ step, next }: { step: AdminSlug; next: Next }) {
  const t = useTranslations('adminJobs.flow');
  return (
    <div className="col-span-full grid grid-cols-subgrid gap-y-3 items-baseline mb-6 pb-4 border-b border-(--color-rule)" data-testid="jobs-flow" data-step={step}>
      <div className="col-span-full lg:col-span-2 mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{t('next')}</div>
      <p className="col-span-full lg:col-span-6 font-serif text-body text-(--color-ink)" data-testid="jobs-flow-next">{next.text}</p>
      <div className="col-span-full lg:col-span-2 lg:justify-self-end"><NextLink next={next} /></div>
    </div>
  );
}

function NextLink({ next }: { next: Next }) {
  return next.href === undefined
    ? null
    : <Link href={next.href} className="sm-hit inline-flex items-center mono text-small text-(--color-ink) underline underline-offset-4 hover:decoration-2"><span className="sm-g-next">{next.cta}</span></Link>;
}
