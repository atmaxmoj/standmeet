// BYOAIEditor — enable toggle + provider chips + public blurb.
// The toggle saves itself; providers and the blurb are saved with the save button (useBYOAI → PUT /byoai).

'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { Chip } from '@/components/admin/atoms/Chip';
import { EditField } from '@/components/admin/sections/page/EditField';
import { Toggle } from '@/components/atoms/Toggle';
import { useBYOAI, type BYOAIProvider, type BYOAIHook } from '@/lib/admin/use-byoai';
import { presetLabel } from '@/lib/inference/preset-label';
import { usePending } from '@/lib/ui/use-pending';

// One name per provider: the preset's label where a preset exists (claude is the anthropic preset).
// Gemini has no preset yet, so it keeps the same "Maker Model" shape by hand.
const ALL_PROVIDERS: readonly { id: BYOAIProvider; label: string }[] = [
  { id: 'claude', label: presetLabel('anthropic') },
  { id: 'openai', label: presetLabel('openai') },
  { id: 'gemini', label: 'Google Gemini' },
];

export function BYOAIEditor() {
  const hook = useBYOAI();
  return (
    <div className="space-y-5" data-testid="byoai-editor">
      <MasterToggle hook={hook} />
      <ProviderPicker hook={hook} />
      <BlurbField hook={hook} />
      <SaveRow hook={hook} />
    </div>
  );
}

function SaveRow({ hook }: { hook: BYOAIHook }) {
  const t = useTranslations('adminPages.byoai');
  // Pending, not disabled, while saving (lib/ui/use-pending): aria-busy + sm-pending's "…"; the
  // name stays "save" (the hint line beside it says "saving").
  // While the settings load a save would write values never read, so a press then does nothing; the
  // button stays enabled and the hint it points at (aria-describedby) says "loading…".
  const pending = usePending(hook.saving);
  const hintId = useId();
  return (
    <div className="flex items-baseline justify-between gap-3 pt-2">
      <SaveHint id={hintId} loading={hook.loading} saving={hook.saving} error={hook.error} />
      <button
        type="button"
        data-testid="byoai-save"
        {...pending.props(() => (hook.loading ? undefined : hook.save()))}
        aria-describedby={hintId}
        className="sm-hit sm-pending shrink-0 sm-btn sm-btn-solid"
      >
        {t('save')}
      </button>
    </div>
  );
}

const HINT: Record<'loading' | 'saving' | 'default', { cls: string; key: string }> = {
  loading: { cls: 'text-(--color-faint)', key: 'hintLoading' },
  saving: { cls: 'text-(--color-muted)', key: 'hintSaving' },
  default: { cls: 'text-(--color-faint)', key: 'hintDefault' },
};

function hintKind(loading: boolean, saving: boolean): 'loading' | 'saving' | 'default' {
  return loading ? 'loading' : (saving ? 'saving' : 'default');
}

function SaveHint({
  id, loading, saving, error,
}: { id: string; loading: boolean; saving: boolean; error: string | null }) {
  const t = useTranslations('adminPages.byoai');
  const cfg = HINT[hintKind(loading, saving)];
  // One always-mounted status region: only its text and tone change, so an error is announced.
  return error
    ? <Hint id={id} cls="text-(--color-accent)" text={error} />
    : <Hint id={id} cls={cfg.cls} text={t(cfg.key)} />;
}

function Hint({ id, cls, text }: { id: string; cls: string; text: string }) {
  return <span id={id} role="status" data-testid="byoai-hint" className={`mono text-meta tracking-[0.12em] ${cls}`}>{text}</span>;
}

// MasterToggle —— turning BYOAI on or off takes effect at once (hook.setEnabled saves only the
// flip, pessimistically: the returned promise keeps the switch busy, and it moves on success). The
// save button stays for the providers and the blurb.
// No rule of its own: the card it sits in already opens with one, and two hairlines 40px apart
// read as a mistake. P-switch: the name on the left, the switch, then the aria-hidden state word.
function MasterToggle({ hook }: { hook: BYOAIHook }) {
  const t = useTranslations('adminPages.byoai');
  const { enabled } = hook.state;
  const nameId = useId();
  return (
    <div className="min-w-0" data-enabled={enabled}>
      <div className="flex items-center gap-3 mb-2">
        <span id={nameId} className="font-serif text-small text-(--color-ink)">{t('modeLabel')}</span>
        <Toggle on={enabled} onToggle={hook.setEnabled} labelledBy={nameId} testid="byoai-toggle" />
        <ToggleFlag enabled={enabled} />
      </div>
      <p className="font-serif text-body text-(--color-muted) sm-measure">
        {t('modeHelp')}
      </p>
    </div>
  );
}

function ToggleFlag({ enabled }: { enabled: boolean }) {
  const t = useTranslations('adminPages.byoai');
  // The flag repeats the switch's aria-checked, so it is hidden from the accessibility tree.
  return <span aria-hidden className="mono text-meta text-(--color-muted)">{enabled ? t('flagOn') : t('flagOff')}</span>;
}

function ProviderPicker({ hook }: { hook: BYOAIHook }) {
  return hook.state.enabled
    ? <ProviderChips providers={hook.state.providers} toggle={hook.toggleProvider} />
    : null;
}

function ProviderChips({
  providers, toggle,
}: { providers: readonly BYOAIProvider[]; toggle: (p: BYOAIProvider) => void }) {
  const t = useTranslations('adminPages.byoai');
  return (
    <div data-testid="byoai-providers">
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2">
        {t('acceptedProviders')}
      </div>
      {/* One provider per line: the card is five tracks wide, so a wrapped run of chips cannot
          start each chip on a column line. */}
      <div className="flex flex-col items-start gap-2">
        {ALL_PROVIDERS.map((p) => (
          <Chip
            key={p.id}
            active={providers.includes(p.id)}
            onClick={() => toggle(p.id)}
          >
            <ChipText on={providers.includes(p.id)} label={p.label} />
          </Chip>
        ))}
      </div>
    </div>
  );
}

// The ✓ (sm-g-check, empty alt text) is decoration: the chip's aria-pressed already says it is on,
// so the name stays the label.
const CHECK_CLASS: Record<string, string> = { true: 'sm-g-check', false: '' };

function ChipText({ on, label }: { on: boolean; label: string }) {
  return <span className={CHECK_CLASS[String(on)]}>{label}</span>;
}

function BlurbField({ hook }: { hook: BYOAIHook }) {
  const t = useTranslations('adminPages.byoai');
  return hook.state.enabled
    ? <EditField
        label={t('blurbLabel')}
        monoHint={t('blurbHint')}
        value={hook.state.blurb}
        onChange={hook.setBlurb}
        multiline={3}
      />
    : null;
}
