// ProviderBookRow — one entry in the book.
//
// The default entry gets a badge, not a button: it's already the default,
// and it can't be deleted (backend 409s). Every other entry gets two
// actions: make default / delete. The "this is the default one" refusal is
// said by the backend — the frontend doesn't restate the rule, or the two
// sides could drift apart.

'use client';

import { useTranslations } from 'next-intl';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { ProviderGasControl } from '@/components/admin/sections/api/ProviderGasControl';
import { ProviderHealth } from '@/components/admin/sections/api/ProviderHealth';
import { formatTokens } from '@/lib/admin/format-tokens';
import { presetLabel } from '@/lib/inference/preset-label';
import type { ProviderView } from '@/lib/admin/use-providers';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

interface Props {
  row: ProviderView;
  setDefault: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

interface RowProps extends Props {
  setGas: (id: string, tokens: number | null) => Promise<void>;
  setRefillCron: (id: string, cron: string) => Promise<void>;
  probe: (id: string) => Promise<void>;
}

// GasGauge — the reading on this fuel tank. Unmetered is shown as
// unmetered: no "0", no progress bar — most owners stay on this tier, and
// an empty gauge would make them think they're being limited.
function GasGauge({ row }: { row: ProviderView }) {
  const t = useTranslations('adminIntegrations.providerBook');
  return (
    <span
      data-testid={`provider-gas-${row.label}`}
      className="sg-2 mono text-meta text-(--color-faint) whitespace-nowrap tabular-nums"
    >
      {row.gas_tokens === null
        ? t('gasUnmetered')
        : `${formatTokens(row.gas_remaining ?? 0)} / ${formatTokens(row.gas_tokens)}`}
    </span>
  );
}

export function ProviderBookRow({ row, setDefault, remove, setGas, setRefillCron, probe }: RowProps) {
  // One ruled block per provider, so every control below plainly belongs to THIS one: its identity,
  // key state, tank reading and actions on one line of tracks, its tank controls on the next. The
  // default entry's rule is vermillion — the "which is default" answer at a glance, not just a badge.
  const edge = row.is_default ? 'is-default' : '';
  return (
    <li data-row="provider"data-testid={`provider-row-${row.label}`} className={`sg-row sg-rule sg-inline-sm ${edge}`}>
      <Identity row={row} />
      {/* Always present, so the cells after it keep their tracks whether or not this is the default. */}
      <span className="sg-1 justify-self-start"><DefaultBadge on={row.is_default} /></span>
      <KeyState configured={row.key_configured} />
      <GasGauge row={row} />
      <Actions row={row} setDefault={setDefault} remove={remove} />
      <ProviderHealth row={row} probe={probe} />
      <ProviderGasControl row={row} setGas={setGas} setRefillCron={setRefillCron} />
    </li>
  );
}

function Identity({ row }: { row: ProviderView }) {
  return (
    <div className="sg-3">
      <div className="font-serif text-body truncate">{row.label}</div>
      <div className="mono text-meta text-(--color-faint) truncate">
        {presetLabel(row.provider)} · {row.model || '—'}
      </div>
    </div>
  );
}

function DefaultBadge({ on }: { on: boolean }) {
  const t = useTranslations('adminIntegrations.providerBook');
  return on ? (
    <span
      data-testid="provider-default-badge"
      className="mono text-meta tracking-[0.14em] uppercase text-(--color-paper) bg-(--color-ink) px-1"
    >
      {t('defaultBadge')}
    </span>
  ) : null;
}

function KeyState({ configured }: { configured: boolean }) {
  const t = useTranslations('adminIntegrations.providerBook');
  return (
    <span className="sg-2 mono text-meta text-(--color-faint) whitespace-nowrap">
      {configured ? t('keySet') : t('keyUnset')}
    </span>
  );
}

function Actions({ row, setDefault, remove }: Props) {
  const t = useTranslations('adminIntegrations.providerBook');
  const run = useAction();
  const pending = usePending();
  return (
    <div className="sg-2 sg-end flex flex-wrap items-center justify-end gap-x-4">
      {!row.is_default && (
        <button
          type="button"
          data-testid={`provider-make-default-${row.label}`}
          aria-label={`${t('makeDefault')} ${row.label}`}
          {...pending.props(() => run(() => setDefault(row.id), { key: `provider-default:${row.id}`, success: t('defaultBadge') }))}
          className="sm-hit sm-pending inline-flex items-center whitespace-nowrap mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
        >
          {t('makeDefault')}
        </button>
      )}
      {/* Deleting drops the stored key with it, no trash → it asks first. */}
      <ConfirmDelete
        label={t('delete')} name={row.label} testId={`provider-delete-${row.label}`}
        onConfirm={() => run(() => remove(row.id), { key: `provider-delete:${row.id}` })}
      />
    </div>
  );
}
