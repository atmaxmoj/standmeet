// ProviderHealth — whether this AI answers, as the instance last saw it, and "check now".
//
// Three things can be known: it answered, it refused (no credit, or the key is not accepted), or
// the last check could not tell. A refusal shows the provider's own words: they say what to fix.
// "Check now" sends the provider one request with a one-token answer.

'use client';

import { useId } from 'react';

import { useTranslations } from 'next-intl';

import { Toggle } from '@/components/atoms/Toggle';
import { useProviderAlerts } from '@/lib/admin/use-provider-alerts';
import { healthLine, type ProviderView } from '@/lib/admin/use-providers';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';
import { useStamp } from '@/lib/ui/use-stamp';

const TONE: Record<string, string> = {
  failing: 'text-(--color-accent)',
  ok: 'text-(--color-muted)',
  '': 'text-(--color-faint)',
};

function useHealthText(row: ProviderView): string {
  const t = useTranslations('adminIntegrations.providerBook');
  const stamp = useStamp();
  const { detail, checked_at: at } = row.health;
  // Every line gets both values; each uses the one its sentence names.
  return t(healthLine(row.health), { detail, when: stamp.ago(at ?? '') });
}

export function ProviderHealth({ row, probe }: { row: ProviderView; probe: (id: string) => Promise<void> }) {
  const t = useTranslations('adminIntegrations.providerBook');
  const run = useAction();
  const pending = usePending();
  const text = useHealthText(row);
  return (
    <div className="sg-under flex flex-wrap items-baseline gap-x-4">
      <span
        data-testid={`provider-health-${row.id}`}
        className={`mono text-meta break-words ${TONE[row.health.state] ?? TONE['']!}`}
      >
        {text}
      </span>
      {row.key_configured && (
        <button
          type="button"
          data-testid={`provider-probe-${row.id}`}
          aria-label={`${t('healthCheck')} ${row.label}`}
          {...pending.props(() => run(() => probe(row.id), { key: `provider-probe:${row.id}`, success: t('healthChecked') }))}
          className="sm-hit sm-pending inline-flex items-center whitespace-nowrap mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
        >
          {t('healthCheck')}
        </button>
      )}
    </div>
  );
}

// ProviderAlertsSwitch — the daily check and its mail, on or off.
export function ProviderAlertsSwitch() {
  const t = useTranslations('adminIntegrations.providerBook');
  const s = useProviderAlerts();
  const run = useAction();
  const nameId = useId();
  const whyId = useId();
  return (
    <div className="sg-row items-center" data-testid="provider-alerts">
      <span className="sg-3 flex items-center gap-3">
        <span id={nameId} className="font-serif text-small text-(--color-ink)">{t('alertsLabel')}</span>
        <Toggle
          on={s.enabled}
          onToggle={() => run(() => s.toggle(), { key: 'provider-alerts' })}
          labelledBy={nameId}
          describedBy={whyId}
          testid="provider-alerts-toggle"
        />
      </span>
      <span id={whyId} className="sg-7 font-serif text-small text-(--color-muted)">
        {s.enabled ? t('alertsOn') : t('alertsOff')}
      </span>
    </div>
  );
}
