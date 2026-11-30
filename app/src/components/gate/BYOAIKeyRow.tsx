// BYOAIKeyRow — the "API KEY" field in the gate's BYOAI panel: the shared SecretInput (its eye)
// + shape hint.
// Split out of BYOAIPanel to satisfy check-max-lines; that file keeps the assembly,
// this file is this field's own behavior.

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { SecretInput } from '@/components/atoms/SecretInput';

export function KeyRow({
  id, value, onChange, onBlur, placeholder, keyPrefix, invalid, statusId,
}: {
  // invalid / statusId —— a submit found no key: the field is invalid, and the panel's status line
  // (what is missing) joins its description.
  invalid: boolean; statusId: string;
  // id —— the field's id, owned by the panel: LOAD MODELS without a key moves focus here.
  id: string;
  value: string; onChange: (v: string) => void;
  // onBlur — leaving the field with a key in loads the provider's models (BYOAIPanel).
  onBlur: () => void;
  placeholder: string;
  // keyPrefix — what this provider's key looks like (declared by the preset;
  // empty = self-hosted endpoint, don't check shape).
  keyPrefix: string;
}) {
  const t = useTranslations('gate.byoai');
  // left —— the visitor has left the field once: the shape hint may speak from then on (MWG
  // validate-input-after-interaction), never on the first keystroke.
  const [left, setLeft] = useState(false);
  const leave = () => { setLeft(true); onBlur(); };
  return (
    <>
      <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        {/* nowrap: beside a long note on a phone the two words broke onto two lines. */}
        {/* The visible "required" mark is the SDK panel's word too (byokRequired). */}
        <label htmlFor={id} className="whitespace-nowrap inline-flex items-baseline gap-3">
          {/* The space keeps the two words apart in the field's name ("api key required"). */}
          <span>{t('apiKey')}</span>{' '}
          <span className="lowercase tracking-[0.06em]">{t('required')}</span>
        </label>
        <span id={`${id}-note`} className="text-(--color-faint) lowercase tracking-[0.06em] text-meta">
          {t('keyNote')}
        </span>
      </div>
      {/* The shape hint is listed too: an id with no element yet is skipped, so it is read only
          while the hint shows. */}
      <SecretInput
        id={id} describedBy={describedBy(id, invalid, statusId)} invalid={invalid} onBlur={leave} ariaRequired
        testid="byoai-key" value={value} onChange={onChange} placeholder={placeholder}
        className="sm-field-input sm-mono sm-underline-field"
      />
      <KeyShapeHint id={`${id}-shape`} value={value} prefix={keyPrefix} settled={left} />
    </>
  );
}

// describedBy —— the note and the shape hint always; the status line too while the field is invalid.
function describedBy(id: string, invalid: boolean, statusId: string): string {
  return invalid ? `${id}-note ${id}-shape ${statusId}` : `${id}-note ${id}-shape`;
}

// KeyShapeHint — say something when the shape doesn't look like this provider's key.
//
// The `keyPrefix` comment in the preset says "sanity check", but nothing in the repo
// actually checks it — it declares a slot no one wires up (F-O-4). When a visitor
// pastes the wrong key, they'd otherwise wait until it lands in a conversation, the
// first question fails, and only then — three steps away — see a provider error.
// The field they can actually fix is right here.
//
// **Hint only, never block**: a self-hosted endpoint (ollama / vllm / lm-studio) key
// can look like anything, so making this a hard validation would block legitimate
// configs — that would be worse than the status quo. The submit key stays clickable
// at all times; a test pins this in both directions.
//
// **Not while typing** (round 15 D8): it speaks once the visitor has left the field (`settled`), or
// once the value is long enough to be a whole key (SETTLED_LENGTH). A first keystroke is not a key.
function KeyShapeHint({ id, value, prefix, settled }: { id: string; value: string; prefix: string; settled: boolean }) {
  return hintDue(value, settled) && shapeLooksOff(value, prefix) ? <KeyShapeHintLine id={id} prefix={prefix} /> : null;
}

function hintDue(value: string, settled: boolean): boolean {
  return settled || value.trim().length >= SETTLED_LENGTH;
}

// SETTLED_LENGTH —— no provider's key is shorter than this; a value this long is a whole key.
const SETTLED_LENGTH = 12;

// shapeLooksOff — there's a declared prefix, the visitor actually typed something,
// and it doesn't start with that prefix. Miss any of the three and stay quiet:
// don't nag on an empty field, and don't check shape for a self-hosted endpoint
// (empty prefix).
function shapeLooksOff(value: string, prefix: string): boolean {
  const typed = value.trim();
  return prefix !== '' && typed !== '' && !typed.startsWith(prefix);
}

function KeyShapeHintLine({ id, prefix }: { id: string; prefix: string }) {
  const t = useTranslations('gate.byoai');
  return (
    <p
      id={id}
      className="mono text-meta tracking-[0.06em] text-(--color-muted) mt-2"
      data-testid="byoai-key-hint"
    >
      {t('keyShapeHint', { prefix })}
    </p>
  );
}
