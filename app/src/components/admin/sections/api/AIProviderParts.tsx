// AIProviderParts — two pieces of "which AI answers for you": the model-and-address disclosure and
// the visible answer to "does it work".

'use client';

import { useState, type ReactNode, type Ref } from 'react';
import { useTranslations } from 'next-intl';

import { focusOnMount, useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';

import type { AIProviderPresetView } from '@/lib/api/admin';
import { useOwnerCheck, type CheckState } from '@/lib/inference/owner-check';
import { applySaveSuccess, type AIProviderHook } from '@/lib/admin/use-ai-provider';
import type { ProviderFormState } from '@/lib/inference/provider-form';
import { useToast } from '@/lib/ui/toast';
import { usePending } from '@/lib/ui/use-pending';

// The two named first; the first is the recommendation.
export const PRIMARY: readonly string[] = ['anthropic', 'openai'];

// ProviderChoice — one of the two first choices: its radio card, with why for each.
export function ProviderChoice({ preset, active, onPick }: {
  preset: AIProviderPresetView; active: boolean; onPick: (name: string) => void;
}) {
  const t = useTranslations('adminIntegrations.design.ai');
  const recommended = preset.name === PRIMARY[0];
  return (
    <ProviderOption
      preset={preset} active={active} onPick={onPick}
      note={recommended ? `${t('recommended')} · ${t('recommendedWhy')}` : t('openaiWhy')}
    />
  );
}

const OPTION: Record<string, string> = {
  true: 'border-(--color-ink) text-(--color-ink)',
  // --color-muted, not --color-rule: an unpicked card's edge is the control's boundary (3:1, WCAG 1.4.11).
  false: 'border-(--color-muted) text-(--color-muted) hover:text-(--color-ink)',
};

// ProviderOption — the same radio card setup uses (auth/SetupProviderFields): a native radio in the
// panel's fieldset, its name the label, so a click on it picks the provider and the arrow keys move
// the pick. The why-note sits outside the label (inside, it joined the radio's name) and the radio
// points at it with aria-describedby (MWG forms).
export function ProviderOption({ preset, active, note, onPick }: {
  preset: AIProviderPresetView; active: boolean; note: string; onPick: (name: string) => void;
}) {
  const noteId = `ai-provider-${preset.name}-note`;
  return (
    <div className={`sg-7 flex flex-wrap items-center gap-x-3 gap-y-1 border px-4 py-3 ${OPTION[String(active)]}`}>
      <label data-testid={`ai-provider-${preset.name}`} className="sm-hit flex shrink-0 items-center gap-3 cursor-pointer">
        <input
          type="radio" name="admin-ai-provider" value={preset.name} checked={active}
          onChange={() => onPick(preset.name)}
          aria-describedby={note === '' ? undefined : noteId}
          className="accent-(--color-ink) shrink-0"
        />
        <span className="font-serif text-body">{preset.label}</span>
      </label>
      <p id={noteId} className="mono text-meta text-(--color-muted) m-0 flex-1 min-w-0 basis-full sm:basis-0 sm:text-right">{note}</p>
    </div>
  );
}

// ModelDetails — model and address, behind one disclosure. It opens by itself while no model is
// chosen: save needs one, and a closed box would hide the one thing standing in the way.
export function ModelDetails({ form, children }: { form: ProviderFormState; children: ReactNode }) {
  const t = useTranslations('adminIntegrations.design.ai');
  const model = form.model.trim();
  const [head, tail] = splitTail(t('details'));
  return (
    <details className="sg-panel sg-rule" open={model === ''}>
      <summary className="sg-row sm-hit cursor-pointer list-none">
        {/* The last word and its ▸ never part: the marker (sm-g-more, nowrap inherited) does not wrap
            onto a line alone. */}
        <span className="sg-label">{head}<span className="whitespace-nowrap sm-g-more">{tail}</span></span>
        <span className="sg-8 font-serif text-body text-(--color-ink) truncate">
          {model === '' ? t('detailsEmpty') : friendlyModel(model)}
        </span>
      </summary>
      <div className="sg-detail-body">{children}</div>
    </details>
  );
}

// splitTail — "Which model it runs" → ["Which model it ", "runs"].
function splitTail(s: string): [string, string] {
  const i = s.lastIndexOf(' ') + 1;
  return [s.slice(0, i), s.slice(i)];
}

// friendlyModel — a readable name from a model id, e.g. "claude-haiku-4-5-20251001" → "Claude
// Haiku 4.5". Drops a trailing date, joins version numbers with dots, capitalises words. The raw
// id stays inside the disclosure.
// ponytail: naming heuristic; use the provider's display name if the model list ever carries one.
const UPPER = new Set(['gpt', 'ai', 'llm']);

export function friendlyModel(id: string): string {
  const parts = id.split(/[-_/:]/).filter((p) => p !== '' && !/^\d{8}$/.test(p));
  return parts.reduce<string[]>(addPart, []).join(' ');
}

// addPart — "4" after "4" reads as a version: "4.5"; anything else is a new word.
function addPart(out: string[], p: string): string[] {
  const prev = out.at(-1) ?? '';
  return isVersionTail(prev, p) ? [...out.slice(0, -1), `${prev}.${p}`] : [...out, wordOf(p)];
}

function isVersionTail(prev: string, p: string): boolean {
  return /^\d+$/.test(p) && /\d$/.test(prev);
}

// showCheck — after saving, bring the answer to "does it work" into view; on a phone it would
// otherwise sit below the fold. It glides only when the reader has not asked for reduced motion.
export function showCheck(): void {
  const glide = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
  document.querySelector('[data-check]')?.scrollIntoView({ block: 'center', behavior: SCROLL[String(glide)] });
}

const SCROLL: Record<string, ScrollBehavior> = { true: 'smooth', false: 'auto' };

function wordOf(p: string): string {
  return UPPER.has(p) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1);
}

// CheckResult — the visible answer to "does it work", read from the real model-list call the page
// makes after a save (lib/inference/owner-check). Nothing claims "it works" before that call has
// answered.
const CHECK_TONE: Record<CheckState, string> = {
  unchecked: 'text-(--color-muted)',
  works: 'text-(--color-acid)',
  badKey: 'text-(--color-accent)',
  noReach: 'text-(--color-accent)',
  cantTell: 'text-(--color-muted)',
};

export function ClearBtn({ hook, resetKey }: { hook: AIProviderHook; resetKey: () => void }) {
  const [asking, setAsking] = useState(false);
  // The question swaps in for the button: its "keep" takes focus, and "keep" hands it back to the
  // remounted button, so focus never drops to <body>.
  const trigger = useReturnFocus(asking);
  return hook.state.keyConfigured
    ? (asking ? <ClearConfirm hook={hook} resetKey={resetKey} keep={() => setAsking(false)} />
      : <ClearAsk ask={() => setAsking(true)} btnRef={trigger} />)
    : null;
}

// sm-hit sits on each button literally (not in this constant), so the hit-target scan sees it.
const QUIET_BTN = 'mono text-meta tracking-[0.14em] uppercase';

function ClearAsk({ ask, btnRef }: { ask: () => void; btnRef: Ref<HTMLButtonElement> }) {
  const t = useTranslations('adminIntegrations.aiProvider');
  return (
    <button
      type="button" onClick={ask} ref={btnRef} data-testid="ai-provider-clear-ask"
      className={`sm-hit sg-under mt-2 justify-self-start ${QUIET_BTN} text-(--color-faint) hover:text-(--color-accent)`}
    >
      {t('clearKey')}
    </button>
  );
}

// ClearConfirm — removing the key stops the page answering, so it takes a second, explicit press
// that says so; "keep" is the way back.
function ClearConfirm({ hook, resetKey, keep }: {
  hook: AIProviderHook; resetKey: () => void; keep: () => void;
}) {
  const t = useTranslations('adminIntegrations.aiProvider');
  const toast = useToast();
  // A second press while the key is being cleared is ignored (no double clearKey).
  const pending = usePending();
  return (
    <div className="sg-under mt-2 flex flex-wrap items-baseline gap-4" role="group">
      <span className="font-serif text-small text-(--color-accent)">{t('clearConfirm')}</span>
      <button
        type="button" data-testid="ai-provider-clear"
        {...pending.props(() => runClear(hook, toast, resetKey, t('clearedToast')))}
        className={`sm-hit sm-pending ${QUIET_BTN} text-(--color-accent)`}
      >
        {t('clearYes')}
      </button>
      <button type="button" ref={focusOnMount} onClick={keep} className={`sm-hit ${QUIET_BTN} text-(--color-ink)`}>
        {t('clearNo')}
      </button>
    </div>
  );
}

async function runClear(
  hook: AIProviderHook,
  toast: ReturnType<typeof useToast>, resetKey: () => void, clearedMsg: string,
): Promise<void> {
  const ok = await hook.clearKey();
  // Without a key nothing can answer for it: the last check no longer stands.
  applySaveSuccess(ok, resetKey, () => toast.success(clearedMsg), () => useOwnerCheck.getState().set('unchecked'));
}

export function CheckResult({ state }: { state: CheckState }) {
  const t = useTranslations('adminIntegrations.design.ai.check');
  return (
    <p className={`sg-under font-serif text-small ${CHECK_TONE[state]}`} data-check={state} aria-live="polite">
      {t(state)}
    </p>
  );
}
