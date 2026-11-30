// BYOAIReadyRow — the gate BYOAI panel's last row: the one status slot (ready line, fill hint, or a
// rejection) beside the submit. Split out of BYOAIPanel to stay under the max-lines rule; that file
// keeps the assembly and the form state.

'use client';

import { useTranslations } from 'next-intl';

import type { HintKey } from '@/components/gate/byoai-blame';

// SlotMsg —— a rejection shown in the slot beside the submit, with the testid of its source.
export type SlotMsg = { text: string; testid: string } | null;

export function isValid(key: string, endpoint: string, model: string): boolean {
  return key.length > 12 && endpoint.trim() !== '' && model.trim() !== '';
}

// statusId —— the slot's id: the key field joins it to its description while a press found no key.
export function ReadyRow({
  apiKey, endpoint, model, busy, canStore, tried, message, statusId, hint, live,
}: {
  apiKey: string; endpoint: string; model: string; busy: boolean; canStore: boolean; tried: boolean;
  message: SlotMsg; statusId: string;
  // hint —— what the line says is missing: the key (the fill hint), or the endpoint / model to fill
  // in under "advanced" (the field the last press blamed).
  hint: HintKey;
  // live —— no field is marked, so a rejection moves no focus and must be announced by the slot.
  live: boolean;
}) {
  const trimmedKey = apiKey.trim();
  // When the browser can't store a key, "fields all filled" doesn't count as ready —
  // `ready · using ●●●●99c2` used to render even though not a single byte of the
  // ciphertext had actually been persisted (the same screen's second lie, F-D-14).
  const valid = isValid(trimmedKey, endpoint, model) && canStore;
  return (
    <div className="mt-4 mono text-meta tracking-[0.06em] text-(--color-muted) flex items-baseline justify-between gap-3 flex-wrap">
      {/* The slot is not itself live. A press that found a field missing marks that field and moves
          focus into it; the field lists this slot in aria-describedby, so the reason is read once.
          A rejection with no field marked (a model list or a start that failed) moves no focus, so
          it sits in the always-mounted live part. sm-ready-slot (grid-public.css): on a phone it
          takes the whole row and keeps two lines, so a two-line message and the one-line ready line
          leave the button in place. */}
      <span id={statusId} className="sm-ready-slot">
        <SlotContent message={message} live={live}>
          <ReadyHint valid={valid} apiKey={trimmedKey} canStore={canStore} tried={tried} hint={hint} />
        </SlotContent>
      </span>
      <SubmitButton busy={busy} />
    </div>
  );
}

// SlotContent —— a rejection replaces the ready line / fill hint (children) while it shows; it sits
// in the live part (live) or the plain part (a marked field's focus reads it).
function SlotContent({ message, live, children }: { message: SlotMsg; live: boolean; children: React.ReactNode }) {
  const said = message === null
    ? null
    : <span className="text-(--color-accent)" data-testid={message.testid}>{message.text}</span>;
  const [inLive, inPlain] = PARTS[String(live)]!(said);
  return (
    <>
      <span role="status">{inLive}</span>
      {inPlain}
      {message === null ? children : null}
    </>
  );
}

const PARTS: Record<string, (n: React.ReactNode) => [React.ReactNode, React.ReactNode]> = {
  true: (n) => [n, null],
  false: (n) => [null, n],
};

// ReadyHint — when the browser can't store a key, this whole line yields to the
// vermillion note at the top of the panel (F-D-14). Leaving it up would be a third lie: all three
// fields are filled, yet it would still shout "fill endpoint, model + key" — telling
// the visitor to redo work that's already done and wouldn't help anyway.
// After a submit with something missing, the fill hint turns to the error colour: it is now the
// reason the button did nothing.
const FILL_TONE: Record<string, string> = { true: 'text-(--color-accent)', false: 'text-(--color-faint)' };

function ReadyHint(
  { valid, apiKey, canStore, tried, hint }:
  { valid: boolean; apiKey: string; canStore: boolean; tried: boolean; hint: HintKey },
) {
  const t = useTranslations('gate.byoai');
  return !canStore
    ? <span />
    : valid
      ? <span>{t('readyUsing')} <MaskedKey value={apiKey} /></span>
      : <span className={FILL_TONE[String(tried)]} data-testid="byoai-fill-hint">{t(hint)}</span>;
}

function MaskedKey({ value }: { value: string }) {
  const tail = value.slice(-4);
  return (
    <span className="mono text-meta tracking-[0.04em] text-(--color-muted)">
      {Array.from({ length: 12 }).map((_, i) => <span key={i} className="keydot" />)}
      <span className="ml-1 text-(--color-ink)">{tail}</span>
    </span>
  );
}

// Its words stay the same while it starts (settled rule): aria-busy + sm-pending carry the state.
// Never disabled: the form's usePendingSubmit ignores a repeat press, and focus stays on the button.
function SubmitButton({ busy }: { busy: boolean }) {
  const t = useTranslations('gate.byoai');
  return (
    <button
      type="submit"
      aria-busy={busy || undefined}
      data-testid="byoai-submit"
      className="sm-pending sm-hit mono text-meta tracking-[0.16em] uppercase text-(--color-paper) bg-(--color-ink) px-4 py-3 hover:bg-(--color-accent) transition-colors shrink-0 ml-auto"
    >
      <span className="sm-g-enter">{t('submit')}</span>
    </button>
  );
}
