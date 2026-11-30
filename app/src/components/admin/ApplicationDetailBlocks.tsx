// ApplicationDetailBlocks —— the plain-words blocks of an application's detail: what you sent, and
// whether a follow-up is due. The detail's left column answers the owner's questions in the
// order they are asked; the résumé itself is on the right, so "what you sent" points at it.

'use client';

import { useTranslations } from 'next-intl';

import { followupLabelKey, type Application } from '@/lib/admin/applications-model';
import { useStamp } from '@/lib/ui/use-stamp';

export const DETAIL_HEAD = 'sm-smallcaps';
export const DETAIL_BLOCK = 'mt-5 pt-4 border-t border-(--color-rule)';

export function SentBlock({ app }: { app: Application }) {
  const t = useTranslations('adminJobs');
  const stamp = useStamp();
  return (
    <section>
      <div className={DETAIL_HEAD}>{t('detail.sentHead')}</div>
      <p className="font-serif text-body text-(--color-ink) mt-2">{t('detail.sentLine', { company: app.company, role: app.role })}</p>
      <p className="mono text-meta text-(--color-muted) mt-1">{t('applications.metaCommitted', { date: stamp.minute(app.committedAt) })}</p>
    </section>
  );
}

// FollowBlock —— the follow-up state the application row carries (due, or cold after two nudges);
// nothing to follow up says nothing. The detail carries no date, so none is shown.
export function FollowBlock({ app }: { app: Application }) {
  const t = useTranslations('adminJobs');
  const key = followupLabelKey(app.followup);
  return key === '' ? null : (
    <section className={DETAIL_BLOCK} data-testid="application-follow-up">
      <div className={DETAIL_HEAD}>{t('detail.followHead')}</div>
      <p className="font-serif text-body text-(--color-ink) mt-2">{t(key)}</p>
    </section>
  );
}
