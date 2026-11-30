// PageNavWidget —— navigation to the owner's OTHER published microsites (slug + title), so the
// homepage (or any page) links the rest of the site without hand-listing slugs. `exclude` drops
// the current page's own slug so a page never links to itself.
//
// Drop-in: `<PageNavWidget exclude="home" />`. Optional `heading` overrides the label.

'use client';

import React, { useEffect, useId, useState } from 'react';
import type { MicrositeLink } from '@standmeet/sdk-core';

import { widgetClient } from './client.js';
import { useT } from '../i18n.js';

export interface PageNavWidgetProps {
  readonly heading?: string;
  readonly exclude?: string;
}

export function PageNavWidget(
  { heading, exclude }: PageNavWidgetProps,
): React.ReactElement | null {
  const t = useT();
  // The nav is named by its own visible heading (a page may carry several navs).
  const headingId = useId();
  const [pages, setPages] = useState<MicrositeLink[]>([]);
  useEffect(() => { widgetClient.fetchMicrosites().then(setPages).catch(() => undefined); }, []);

  const others = pages.filter((p) => p.slug !== exclude);
  if (others.length === 0) return null;
  return (
    <nav data-testid="page-nav-widget" className="w-full" aria-labelledby={headingId}>
      <div id={headingId} className="mono smw-t-meta tracking-[0.14em] uppercase text-(--color-faint) mb-4">
        {heading ?? t('pageNavHeading')}
      </div>
      {/* Inline structural layout (see CorpusWidget): a consumer that doesn't compile `flex-col`
          would otherwise run the nav links horizontally. */}
      <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', listStyle: 'none', margin: 0, padding: 0 }}>
        {others.map((p) => (
          <li key={p.slug}>
            <a
              href={`/p/${p.slug}/`}
              data-testid={`page-nav-widget-link-${p.slug}`}
              className="smw-nav-link smc-g-next group inline-flex items-baseline no-underline text-(--color-faint) hover:text-(--color-ink)"
            >
              <span className="font-serif text-(--color-ink) group-hover:underline underline-offset-4 transition-colors smw-t-lead">
                {p.title}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
