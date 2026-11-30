// monitor-words —— the traffic page's words, and its one-sentence headline. Every word comes from
// the adminShell.monitor catalog.

'use client';

import { useTranslations } from 'next-intl';

import type { MonitorSummary, MonitorWindow } from '@/lib/admin/use-monitor';

export function usePlainWords(): (k: string) => string {
  const t = useTranslations('adminShell.monitor');
  return (k: string) => t(k);
}

// Where on the page it happened, and what they did, in words; unknown ids are shown as they are.
export function useSurfaceWord(): (s: string) => string {
  const t = useTranslations('adminShell.monitor.surface');
  return (s) => (t.has(s) ? t(s) : s);
}

export function useKindWord(): (k: string) => string {
  const t = useTranslations('adminShell.monitor.kind');
  return (k) => (t.has(k) ? t(k) : k.replace(/_/g, ' '));
}

// Headline —— one sentence the numbers below add up to. Nobody yet is its own face, not "0 people
// came 0 times"; counted on visits, since a visit can be counted before a person is.
export function Headline({ summary, window }: { summary: MonitorSummary; window: MonitorWindow }) {
  const t = useTranslations('adminShell.monitor');
  const span = t(`windows.${window}`);
  return (
    <p className="col-span-full lg:col-span-7 m-0 mb-6 font-serif text-lead text-(--color-ink)" data-testid="monitor-headline">
      {summary.visits === 0
        ? t('headlineNone', { span })
        : t('headlineSome', { span, visits: summary.visits, views: summary.views })}
    </p>
  );
}
