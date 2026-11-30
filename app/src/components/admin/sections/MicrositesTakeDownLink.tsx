// MicrositesTakeDownLink — the "take down" action on a microsite row / the homepage row.
//
// Take down clears the live build; the build itself is kept. So it does not ask first: the toast
// says what happened and offers "put it back", which re-promotes the build that was live a moment
// ago. A second press while the request runs is ignored (aria-busy + sm-pending). Not shown for a
// page that is not live: something that cannot be taken down offers no take-down.

'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, type RefObject } from 'react';

import { useMicrosites, type MicrositeSummary } from '@/lib/admin/use-microsites';
import { usePendingRun } from '@/lib/ui/danger-action';
import { useToast } from '@/lib/ui/toast';
import { useAction } from '@/lib/ui/use-action';
import { useReportError } from '@/lib/ui/use-report-error';

const BTN = 'sm-pending sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)';

export function TakeDownLink({ page }: { page: MicrositeSummary }) {
  return page.has_live ? <TakeDownButton page={page} /> : null;
}

function TakeDownButton({ page }: { page: MicrositeSummary }) {
  const t = useTranslations('adminPages.microsites');
  const takeDown = useTakeDown(page);
  const ref = useRef<HTMLButtonElement>(null);
  useFocusCellOnUnmount(ref);
  return (
    <button
      type="button" ref={ref}
      data-testid={`microsite-takedown-${page.slug}`}
      // Every live page row has one: the name carries the page after the visible word.
      aria-label={`${t('takeDown')}: ${t('slugPath', { slug: page.slug })}`}
      aria-busy={takeDown.busy}
      className={BTN}
      onClick={takeDown.run}
    >
      {t('takeDown')}
    </button>
  );
}

// useFocusCellOnUnmount —— a page taken down loses its take-down (nothing to take down any more).
// If that drops focus to <body>, focus the first action in the same cell ("edit"). A row that left
// the page entirely has a detached cell, so nothing here moves; the delete's own rule handles it.
function useFocusCellOnUnmount(ref: RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    const cell = ref.current?.closest('td') ?? null;
    return () => focusFirstIfDropped(cell);
  }, [ref]);
}

function focusFirstIfDropped(cell: HTMLElement | null): void {
  document.activeElement === document.body && focusFirst(cell);
}

function focusFirst(cell: HTMLElement | null): void {
  cell?.querySelector<HTMLElement>('a, button')?.focus();
}

// useTakeDown —— take the page down, then offer to put the build that was live back.
function useTakeDown(page: MicrositeSummary): { busy: boolean; run: () => void } {
  const t = useTranslations('adminPages.microsites');
  const { rollback, promote } = useMicrosites();
  const toast = useToast();
  const report = useReportError();
  const run = useAction();
  const pending = usePendingRun();
  const { slug } = page;
  const buildID = page.live_build_id ?? '';
  const putBack = () => void run(() => promote(slug, buildID), { key: `putback:${slug}`, success: t('backLive', { slug }) });
  const takeDown = () => pending.run(() => rollback(slug).then(
    () => toast.success(t('tookDown', { slug }), { label: t('putBack'), onClick: putBack }),
    report,
  ));
  return { busy: pending.busy, run: takeDown };
}
