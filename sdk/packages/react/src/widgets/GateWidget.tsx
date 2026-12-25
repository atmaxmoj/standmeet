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
    <a href="/gate" data-testid="gate-widget" className="smw-gate-widget">
      <div className="smw-gate-kicker smw-t-meta">
        {t('gateKicker')}
      </div>
      <div className="smw-gate-label smw-t-lead">
        {label ?? t('gateLabel')}
      </div>
      <div className="smw-gate-sub smc-g-next smw-t-meta">
        {sublabel ?? t('gateSublabel')}
      </div>
    </a>
  );
}
