// GateWidget —— the access CTA: a distinct block that clicks through to /gate, where a visitor
// enters an access code, brings their own key (BYOAI), or requests access. Separate from the
// AgentWidget on purpose — this is "manage access", not "ask a question".
//
// Drop-in: `<GateWidget />`. Optional `label` / `sublabel` override the copy.

'use client';

import React from 'react';
import { useT } from '../i18n.js';

export interface GateWidgetProps {
  readonly label?: string;
  readonly sublabel?: string;
}

export function GateWidget({ label, sublabel }: GateWidgetProps): React.ReactElement {
  const t = useT();
  return (
    <a
      href="/gate"
      data-testid="gate-widget"
      // A rule above, no box: side padding would start the words off the page's column line.
      className="smw-gate-widget group block border-t border-(--color-rule) hover:border-(--color-ink) transition-colors py-4 no-underline"
    >
      <div className="mono smw-t-meta tracking-[0.14em] uppercase text-(--color-faint) group-hover:text-(--color-ink) transition-colors mb-1">
        {t('gateKicker')}
      </div>
      <div className="font-serif text-(--color-ink) smw-t-lead">
        {label ?? t('gateLabel')}
      </div>
      <div className="smc-g-next mono smw-t-meta text-(--color-muted) mt-1 group-hover:text-(--color-ink) transition-colors">
        {sublabel ?? t('gateSublabel')}
      </div>
    </a>
  );
}
