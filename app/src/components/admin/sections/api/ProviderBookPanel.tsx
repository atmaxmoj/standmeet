// ProviderBookPanel — under "which AI answers for you" on /admin/providers.
//
// First, in the open: how much the AI may spend — how much is left, who it is for, and what happens
// when it runs out. That is the default entry's tank. Then, behind "more AIs": the book itself —
// other entries, which is default, adding and deleting. The entries picked in code and role
// dropdowns come from here.

'use client';

import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ProviderAddForm } from '@/components/admin/sections/api/ProviderAddForm';
import { ProviderBookRow } from '@/components/admin/sections/api/ProviderBookRow';
import { ProviderGasControl } from '@/components/admin/sections/api/ProviderGasControl';
import { ProviderAlertsSwitch } from '@/components/admin/sections/api/ProviderHealth';
import { InlineSkeleton } from '@/components/skeletons/InlineSkeleton';
import { formatTokens } from '@/lib/admin/format-tokens';
import { useProviders, type ProvidersHook, type ProviderView } from '@/lib/admin/use-providers';
import { usePresets } from '@/lib/inference/use-presets';
import { useEffectErrorToast } from '@/lib/ui/toast';

export function ProviderBookPanel() {
  const hook = useProviders();
  useEffectErrorToast(hook.error);
  return (
    <div data-testid="provider-book-panel" className="sg-stack">
      <Allowance hook={hook} />
      <More hook={hook} />
    </div>
  );
}

// ── how much it may spend ─────────────────────────────────────────────────────

function Allowance({ hook }: { hook: ProvidersHook }) {
  const t = useTranslations('adminIntegrations.design.ai');
  const row = hook.providers.find((p) => p.is_default);
  return (
    <section className="sg-panel">
      <AdminSectionHead>{t('allowance')}</AdminSectionHead>
      <p className="sg-prose">{t('allowanceLead')}</p>
      <p className="sg-prose text-small">{t('unit')}</p>
      <AllowanceBody hook={hook} row={row} />
    </section>
  );
}

function AllowanceBody({ hook, row }: { hook: ProvidersHook; row: ProviderView | undefined }) {
  const t = useTranslations('adminIntegrations.design.ai');
  return row === undefined
    ? <p className="sg-7 font-serif text-body text-(--color-muted)">{t('noDefault')}</p>
    : <Tank hook={hook} row={row} />;
}

// Tank — three states, three faces: no limit (nothing stops spending), a limit with some left, and
// a limit that is spent. Each says what happens next and keeps the one control that changes it.
function Tank({ hook, row }: { hook: ProvidersHook; row: ProviderView }) {
  return (
    <div className="sg-panel" data-testid="allowance">
      <TankReading row={row} />
      <TankRefill row={row} />
      <ProviderGasControl row={row} setGas={hook.setGas} setRefillCron={hook.setRefillCron} />
    </div>
  );
}

function TankReading({ row }: { row: ProviderView }) {
  return row.gas_tokens === null ? <Unlimited /> : <Left row={row} total={row.gas_tokens} />;
}

function Unlimited() {
  const t = useTranslations('adminIntegrations.design.ai');
  return (
    <div className="sg-row">
      <span className="sg-3 font-serif text-title text-(--color-ink)">{t('noLimit')}</span>
      <p className="sg-7 font-serif text-small text-(--color-muted)">{t('noLimitWhy')}</p>
    </div>
  );
}

const SPENT_TONE: Record<string, string> = { true: 'text-(--color-accent)', false: 'text-(--color-ink)' };

function Left({ row, total }: { row: ProviderView; total: number }) {
  const t = useTranslations('adminIntegrations.design.ai');
  const left = row.gas_remaining ?? 0;
  const percent = total > 0 ? Math.round((left / total) * 100) : 0;
  return (
    <div className="sg-row">
      <span className={`sg-3 font-serif text-title ${SPENT_TONE[String(left <= 0)]}`}>
        {t('left', { percent })}
      </span>
      <div className="sg-7 flex flex-col gap-1">
        <span className="mono text-meta text-(--color-muted)">
          {t('leftOf', { left: formatTokens(left), total: formatTokens(total) })}
        </span>
        <p className="font-serif text-small text-(--color-muted)">{t('runsOut')}</p>
      </div>
    </div>
  );
}

function TankRefill({ row }: { row: ProviderView }) {
  const t = useTranslations('adminIntegrations.design.ai');
  const cron = row.gas_refill_cron.trim();
  return row.gas_tokens === null ? null : (
    <p className="sg-under mono text-meta text-(--color-muted)">
      {cron === '' ? t('noRefill') : t('refill', { cron })}
    </p>
  );
}

// ── more AIs: the book itself ─────────────────────────────────────────────────

function More({ hook }: { hook: ProvidersHook }) {
  const t = useTranslations('adminIntegrations.design.ai');
  const tb = useTranslations('adminIntegrations.providerBook');
  return (
    <details className="sg-panel sg-rule">
      <summary className="sg-row sm-hit cursor-pointer list-none">
        <span className="sg-3 font-serif text-lead text-(--color-ink)"><span className="sm-g-more">{t('more')}</span></span>
        <span className="sg-7 font-serif text-small text-(--color-muted)">{t('moreWhy')}</span>
      </summary>
      <div className="sg-detail-body">
        <p className="sg-prose">{tb('intro')}</p>
        <Body hook={hook} />
      </div>
    </details>
  );
}

function Body({ hook }: { hook: ProvidersHook }) {
  const presets = usePresets();
  const ready = hook.status === 'ready' && presets !== null;
  return ready
    ? (
      <>
        <ProviderAlertsSwitch />
        <List hook={hook} />
        <ProviderAddForm presets={presets} create={hook.createProvider} />
      </>
    )
    : <InlineSkeleton width="w-48" />;
}

function List({ hook }: { hook: ProvidersHook }) {
  const t = useTranslations('adminIntegrations.providerBook');
  return hook.providers.length === 0
    ? (
      <div data-testid="provider-list" className="sm-empty mono text-meta text-(--color-faint)">
        {t('empty')}
      </div>
    )
    : (
      <ul data-testid="provider-list" className="sg-panel sg-list">
        {hook.providers.map((p) => (
          <ProviderBookRow
            key={p.id} row={p}
            setDefault={hook.setDefaultProvider} remove={hook.deleteProvider}
            setGas={hook.setGas} setRefillCron={hook.setRefillCron} probe={hook.probe}
          />
        ))}
      </ul>
    );
}
