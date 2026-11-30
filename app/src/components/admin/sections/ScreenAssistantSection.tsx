// ScreenAssistantSection —— /admin/screen-assistant. The desktop cue app (modified from Cheating
// Daddy) listens on the owner's computer and streams what it heard and its cue cards here over
// MCP, so the owner can read the cards on a phone logged into admin — the desktop window can stay
// minimized. Newest first; leading letters bold (the owner reads faster that way).

'use client';

import { useTranslations } from 'next-intl';

import { CueFeed } from '@/components/CueFeed';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { JobsFlow } from '@/components/admin/sections/jobs/JobsFlow';
import { useScreenAssistant } from '@/lib/admin/use-screen-assistant';

// DOWNLOAD_URL —— the desktop app's builds (the fork's GitHub releases; GPL-3.0, source alongside).
const DOWNLOAD_URL = 'https://github.com/atmaxmoj/cheating-daddy/releases/latest';
const UPSTREAM_URL = 'https://github.com/sohzm/cheating-daddy';

// Step 5's next line: before a session, get the app; during one, keep the page open.
const ASSISTANT_NEXT: Record<string, string> = { false: 'assistantNone', true: 'assistantSome' };

export function ScreenAssistantSection() {
  const t = useTranslations('adminJobs');
  const f = useTranslations('adminJobs.flow');
  const { events, error } = useScreenAssistant();
  return (
    <>
      <SectionHeader kicker={t('screenAssistant.kicker')} slug="screen-assistant" />
      <JobsFlow step="screen-assistant" next={{ text: f(ASSISTANT_NEXT[String(events.length > 0)]!) }} />
      <p className="block lg:col-span-7 font-serif text-body text-(--color-muted) mb-4">{t('screenAssistant.intro')}</p>
      {/* A subgrid row: the button takes three tracks, the credit starts on the next column line. */}
      <div className="items-baseline gap-y-2 mb-6">
        <a href={DOWNLOAD_URL} data-testid="assistant-download" className="sm-btn sm-btn-outline sm-btn-sm col-span-full sm:col-span-3 justify-self-start">
          {t('screenAssistant.download')}
        </a>
        <span className="col-span-full sm:col-span-9 lg:col-span-7 mono text-meta text-(--color-muted)">
          {t.rich('screenAssistant.credit', {
            upstream: (c) => <a href={UPSTREAM_URL} className="sm-hit inline-flex items-center underline">{c}</a>,
          })}
        </span>
      </div>
      {/* Always mounted: only the text changes, so a load failure is announced. */}
      <p role="status" className="block mono text-meta text-(--color-accent) mb-4 empty:mb-0">{error ?? ''}</p>
      {events.length === 0 ? <Empty /> : <CueFeed events={events} />}
    </>
  );
}

function Empty() {
  const t = useTranslations('adminJobs');
  return (
    <div className="sm-empty">
      <div className="sm-smallcaps mb-2">{t('screenAssistant.emptyKicker')}</div>
      <p className="sm-empty-hint font-serif">{t('screenAssistant.emptyHint')}</p>
    </div>
  );
}
