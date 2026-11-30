// ConsentBanner —— the visitor's tracking-consent prompt (GDPR accept/decline). Shown only while
// the choice is unset; a click stores it and the banner leaves. It rides with TrackVisit, so it
// appears on exactly the visitor pages that would record something and never on admin.
//
// Rendering nothing once decided is a return of null (a ternary, not an `if`): the presentation
// layer here holds no branching logic beyond "decided yet or not".

'use client';

import { useTranslations } from 'next-intl';

import { setConsent } from '@/lib/monitor/consent';
import { useConsent } from '@/lib/monitor/use-consent';
import { usePublishedHeight } from '@/lib/visitor/use-dock-height';

// The shared outline button, the same for both answers. sm-hit sits on each button itself, where
// the touch-target check reads it.
const ANSWER = 'sm-btn sm-btn-outline';

// FRAME —— where the bar sits. One place on every public page (round 27 V7):
//   docked —— a sheet at the bottom of the window. Pages render it last in their flow and it sticks
//             to the bottom (sm-consent-docked, grid-public.css), so it covers nothing; in the chat
//             room it sits in the docked block right above the composer; on /wiki it stacks above
//             the reader's chat bar. It is never laid over content: a fixed bar must not hide what
//             it covers (MWG form-factor). sm-consent-docked bleeds it to the window's edges.
const FRAME = {
  docked: 'sm-consent-docked border-t border-(--color-rule) bg-(--color-surface) py-3',
} as const;

export function ConsentBanner({ place = 'docked' }: { place?: keyof typeof FRAME }) {
  const t = useTranslations('visitor.consent');
  const consent = useConsent();
  // Its height, as --sm-consent-h: the page's scroll-padding keeps a focused control clear of it.
  const sheet = usePublishedHeight('--sm-consent-h');
  return consent !== 'unset' ? null : (
    <div ref={sheet} data-testid="consent-banner" className={FRAME[place]}>
      {/* sm-span-12 — the public page grid's full span: the words start on column 1 and the
          buttons end on column 12. On a phone the sentence takes the full width and the two
          answers sit under it. */}
      <div className="sm-span-12 flex max-sm:flex-col sm:items-center sm:justify-between gap-2 sm:gap-4">
        <div
          title={t('body')}
          className="font-serif text-meta sm:text-small text-(--color-ink) sm-measure"
        >
          <span className="mono text-meta tracking-[0.16em] uppercase text-(--color-muted) mr-2">
            {t('title')}
          </span>
          {t('body')}
        </div>
        <div className="sm-consent-answers">
          {/* Two answers of equal weight: the same square outline button, so neither is the nudge. */}
          <button
            type="button"
            data-testid="consent-decline"
            onClick={() => setConsent('declined')}
            className={`sm-hit ${ANSWER}`}
          >
            {t('decline')}
          </button>
          <button
            type="button"
            data-testid="consent-accept"
            onClick={() => setConsent('accepted')}
            className={`sm-hit ${ANSWER}`}
          >
            {t('accept')}
          </button>
        </div>
      </div>
    </div>
  );
}
