// ProviderGasControl — set this provider's token budget and (for a metered tank) its auto-refill
// schedule. Gas is NOT money: it's a self-set cap on how many tokens this provider may spend per
// period; the cron re-opens it on schedule, and when it's spent visitors are asked for a code or
// their own key. A help line under the field says exactly that, because "budget/refill" is not obvious at a
// glance (the old "充值/recharge" wording read as topping up a paid balance — it isn't).

'use client';

import { useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import type { ProviderView } from '@/lib/admin/use-providers';
import { usePointAt } from '@/lib/ui/announce';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

interface GasProps {
  row: ProviderView;
  setGas: (id: string, tokens: number | null) => Promise<void>;
  setRefillCron: (id: string, cron: string) => Promise<void>;
}

export function ProviderGasControl({ row, setGas, setRefillCron }: GasProps) {
  const t = useTranslations('adminIntegrations.providerBook');
  const id = useId();
  const gas = useGasFill(row, setGas, t('gasFilled'), `${id}-why`);
  const filling = usePending();
  // The help is visible text tied to the field (it used to be a hover-only title, which a keyboard,
  // a screen reader and a phone never reach).
  return (
    <div className="sg-row">
      <label htmlFor={`${id}-gas`} className="sg-label">{t('gasLabel')}</label>
      <input
        id={`${id}-gas`}
        ref={gas.inputRef}
        aria-describedby={`${id}-help ${id}-why`}
        aria-invalid={gas.refused}
        type="number"
        min={1}
        inputMode="numeric"
        data-testid={`provider-gas-input-${row.label}`}
        value={gas.text}
        onChange={(e) => gas.setText(e.target.value)}
        placeholder={t('gasFillPlaceholder')}
        className="sg-2 sm-field-input sm-mono sm-field-xs"
      />
      <button
        type="button"
        data-testid={`provider-gas-fill-${row.label}`}
        {...filling.props(gas.fill)}
        className="sm-hit sm-pending sg-2 justify-self-start mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
      >
        {t('gasFill')}
      </button>
      <WhyOff id={`${id}-why`} show={gas.refused} />
      <p id={`${id}-help`} className="sg-under sm-field-hint">{t('gasHelp')}</p>
      {row.gas_tokens !== null && <RefillControls row={row} setGas={setGas} setRefillCron={setRefillCron} />}
    </div>
  );
}

// useGasFill —— SET LIMIT stays enabled (MWG forms). A press without a whole number above 0 says why
// next to the field and focuses it (after the render that wrote the reason, so the field's
// describedby reads it once); `refused` holds until the field holds a usable number.
function useGasFill(row: ProviderView, setGas: GasProps['setGas'], filled: string, whyId: string) {
  const [text, setText] = useState('');
  const [pressed, setPressed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const point = usePointAt(whyId);
  const run = useAction();
  const tokens = parseInt(text.trim(), 10);
  const budgetable = Number.isFinite(tokens) && tokens > 0;
  const refuse = () => { setPressed(true); point(inputRef); };
  const send = () => run(async () => { await setGas(row.id, tokens); setText(''); setPressed(false); }, { key: `gas-fill:${row.id}`, success: filled });
  const fill = () => (budgetable ? send() : refuse());
  return { text, setText, inputRef, fill, refused: pressed && !budgetable };
}

// WhyOff —— always mounted and not live: a refused press moves focus into the field, which reads it
// once through aria-describedby.
function WhyOff({ id, show }: { id: string; show: boolean }) {
  const t = useTranslations('adminIntegrations.providerBook');
  return <span id={id} className="sg-under sm-status-line mono text-meta text-(--color-accent)">{show ? t('gasFillWhyOff') : ''}</span>;
}

// useCronSet —— SET stays enabled. A press with the schedule unchanged sends nothing and says
// "nothing changed"; editing the field clears that line.
function useCronSet(row: ProviderView, setRefillCron: GasProps['setRefillCron'], saved: string) {
  const [cron, setCronText] = useState(row.gas_refill_cron);
  const [unchanged, setUnchanged] = useState(false);
  const run = useAction();
  const dirty = cron.trim() !== row.gas_refill_cron;
  const setCron = (v: string) => { setCronText(v); setUnchanged(false); };
  const send = () => run(() => setRefillCron(row.id, cron.trim()), { key: `gas-cron:${row.id}`, success: saved });
  const press = () => (dirty ? send() : setUnchanged(true));
  return { cron, setCron, press, unchanged };
}

// RefillControls — only meaningful for a metered tank: its auto-refill schedule + the meter switch.
function RefillControls({ row, setGas, setRefillCron }: GasProps) {
  const t = useTranslations('adminIntegrations.providerBook');
  const cronSet = useCronSet(row, setRefillCron, t('gasRefillSaved'));
  const run = useAction();
  const settingCron = usePending();
  const unmetering = usePending();
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="sg-label">{t('gasRefillLabel')}</label>
      <input
        id={id}
        type="text"
        data-testid={`provider-refill-cron-input-${row.label}`}
        value={cronSet.cron}
        onChange={(e) => cronSet.setCron(e.target.value)}
        aria-describedby={`${id}-same`}
        placeholder="0 0 * * *"
        autoCapitalize="none" autoCorrect="off" spellCheck={false}
        className="sg-2 sm-field-input sm-mono sm-field-xs"
      />
      <button
        type="button"
        data-testid={`provider-refill-cron-set-${row.label}`}
        {...settingCron.props(cronSet.press)}
        className="sm-hit sm-pending sg-2 justify-self-start mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
      >
        {t('gasRefillSet')}
      </button>
      {/* Always mounted (role=status): an unchanged press says so instead of a greyed-out button. */}
      <span id={`${id}-same`} role="status" className="sm-status-line sg-under mono text-meta text-(--color-muted)">
        {cronSet.unchanged ? t('gasRefillUnchanged') : ''}
      </span>
      <button
        type="button"
        data-testid={`provider-gas-unmeter-${row.label}`}
        {...unmetering.props(() => run(() => setGas(row.id, null), { key: `gas-unmeter:${row.id}`, success: t('gasUnmetered') }))}
        className="sm-hit sm-pending sg-2 sg-end mono text-meta tracking-[0.14em] uppercase text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4"
      >
        {t('gasUnmeter')}
      </button>
    </>
  );
}
