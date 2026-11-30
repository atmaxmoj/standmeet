// EssayFacts —— the two facts an essay has of its own, side by side: is it finished (draft · on
// your page), and who can read it (only me · people with a code · everyone). What a reader without
// access gets sits right under "who can read", so the two are read together.

'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import type { AdminWritingView } from '@/lib/admin/use-writings';
import { TIER_TONE, type Reach } from '@/lib/ui/tier-tone';

// Who can read an essay, in the three words the whole product uses. A draft is "only me" whatever
// it will be once it goes on the page; LATER is the tier it takes then.
export type Tier = 'onlyMe' | 'code' | 'everyone';
const LATER: Record<AdminWritingView['visibility'], Tier> = { public: 'everyone', private: 'code' };
const REACH_OF: Record<Tier, Reach> = { onlyMe: 'me', code: 'codes', everyone: 'all' };

export function tierOf(w: AdminWritingView): Tier {
  return w.published ? LATER[w.visibility] : 'onlyMe';
}

const FACT_LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';
const DETAIL_TEXT = 'm-0 font-serif text-small text-(--color-muted)';

// The state cell holds the "on your page" switch (`stateControl`), not a static word: the fact and
// the control that changes it sit in one place.
export function EssayFacts({ writing, stateControl }: { writing: AdminWritingView; stateControl: ReactNode }) {
  const t = useTranslations('adminCorpus.essays');
  const tier = tierOf(writing);
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-3 m-0">
      <div className="flex flex-col gap-1">
        <dt className={FACT_LABEL}>{t('finished')}</dt>
        <dd className="m-0" data-testid={`writing-status-${writing.slug}`}>
          {stateControl}
        </dd>
      </div>
      <div className="flex flex-col gap-1 sm:col-span-2">
        <dt className={FACT_LABEL}>{t('whoCanRead')}</dt>
        <dd className={`m-0 font-serif text-body ${TIER_TONE[REACH_OF[tier]]}`}>{t(`tier.${tier}`)}</dd>
        <TierDetail writing={writing} tier={tier} />
      </div>
    </dl>
  );
}

// What each tier means for a reader: a draft says nobody else can read it (and what it becomes
// later); "people with a code" shows what a reader without one reads instead.
function TierDetail({ writing, tier }: { writing: AdminWritingView; tier: Tier }) {
  const DETAIL: Record<Tier, () => ReactNode> = {
    onlyMe: () => <DraftDetail writing={writing} />,
    code: () => <TeaserDetail teaser={writing.locked_body} />,
    everyone: () => <EveryoneDetail />,
  };
  return <>{DETAIL[tier]()}</>;
}

function DraftDetail({ writing }: { writing: AdminWritingView }) {
  const t = useTranslations('adminCorpus.essays');
  return (
    <p className={DETAIL_TEXT}>
      {t('draftWhy')} {t('afterPublish', { tier: t(`tier.${LATER[writing.visibility]}`) })}
    </p>
  );
}

function EveryoneDetail() {
  const t = useTranslations('adminCorpus.essays');
  return <p className={DETAIL_TEXT}>{t('everyoneWhy')}</p>;
}

function TeaserDetail({ teaser }: { teaser: string }) {
  const t = useTranslations('adminCorpus.essays');
  return (
    <div className="flex flex-col gap-1 border-l-2 border-(--color-rule) pl-3">
      <span className="font-serif text-small text-(--color-muted)">{t('teaserLabel')}</span>
      <TeaserText teaser={teaser} />
    </div>
  );
}

function TeaserText({ teaser }: { teaser: string }) {
  const t = useTranslations('adminCorpus.essays');
  return teaser.trim() === ''
    ? <span className="font-serif text-small italic text-(--color-faint)">{t('noTeaser')}</span>
    : <span className="font-serif text-small italic text-(--color-ink) line-clamp-3">{teaser}</span>;
}
