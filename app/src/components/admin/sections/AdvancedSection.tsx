// AdvancedSection —— /admin/advanced, the page behind the sidebar's "advanced" disclosure.
//
// One line per section saying what it is for, so a newcomer can pass them all by — the page works
// without touching any of them. The sections are the ones the sidebar marks advanced (one source:
// lib/admin/nav), named by the sidebar's own words (R3). A section that needs the owner moves to
// the top and says why; the rest stay one line each.

'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';

import { SectionHeader } from '@/components/admin/SectionHeader';
import { groupOf, navMessageKey, type AdminSlug } from '@/lib/admin/nav';
import { useWebhookIssue, type WebhookIssue } from '@/lib/admin/use-webhooks';

// The overview lists the advanced sections of its own group (settings) only: corpus has a "more"
// too, but those are kinds of writing, not settings, and have no line of copy here. The overview
// itself is the first advanced item in the sidebar; it does not list itself.
const ADVANCED: readonly AdminSlug[] = groupOf('advanced').items
  .filter((s) => s.advanced === true && s.slug !== 'advanced')
  .map((s) => s.slug);

// Which sections need the owner now, read from their real state: webhooks, when an address is
// failing or switched off.
type NeedsYou = Partial<Record<AdminSlug, WebhookIssue>>;

function ordered(needs: NeedsYou): AdminSlug[] {
  const first = ADVANCED.filter((s) => needs[s] !== undefined);
  return [...first, ...ADVANCED.filter((s) => needs[s] === undefined)];
}

export function AdvancedSection() {
  const t = useTranslations('adminIntegrations.design.advanced');
  const needs: NeedsYou = { webhooks: useWebhookIssue() ?? undefined };
  return (
    <div className="sg-stack" data-testid="advanced-overview">
      {/* The heading is the sidebar's own name for this page (one source, lib/admin/nav). */}
      <SectionHeader slug="advanced" />
      <div className="sg-panel">
        <p className="sg-7 font-serif text-lead text-(--color-ink)">{t('lead')}</p>
        <p className="sg-prose">{t('leadWhy')}</p>
      </div>
      <ul className="sg-panel sg-list">
        {ordered(needs).map((slug) => <AdvancedRow key={slug} slug={slug} issue={needs[slug]} />)}
      </ul>
    </div>
  );
}

// AdvancedRow —— two faces: a plain line (name, what it is for, open), and a line that needs you
// (the same, plus the reason in amber — a warning, not an error — under an ink rule).
const ROW_RULE: Record<string, string> = { true: 'is-accent', false: '' };

function AdvancedRow({ slug, issue }: { slug: AdminSlug; issue: WebhookIssue | undefined }) {
  const t = useTranslations('adminIntegrations.design.advanced');
  const nav = useTranslations('adminNav');
  return (
    <li className={`sg-row sg-rule ${ROW_RULE[String(issue !== undefined)]}`} data-testid={`advanced-${slug}`}>
      <span className="sg-2 font-serif text-body text-(--color-ink)">{nav(navMessageKey(slug))}</span>
      <div className="sg-6 flex flex-col gap-1">
        <p className="font-serif text-small text-(--color-muted)">{t(slug)}</p>
        <Issue issue={issue} />
      </div>
      <Link href={`/admin/${slug}`} aria-label={`${t('open')}: ${nav(navMessageKey(slug))}`} className="sg-2 sg-end sm-hit sm-g-next mono text-meta text-(--color-ink) underline underline-offset-4 hover:decoration-2">
        {t('open')}
      </Link>
    </li>
  );
}

function Issue({ issue }: { issue: WebhookIssue | undefined }) {
  const t = useTranslations('adminIntegrations.design.advanced');
  return issue === undefined ? null : (
    <p className="mono text-meta text-(--color-amber)">{t('needsYou')} · {t(issue.key, { n: issue.n })}</p>
  );
}
