// RawDumpBox — the "quick dump" entry point. Owner can paste a thought directly in admin.
// POST /api/admin/corpus/raw is wired: onAdd goes through useRaw().addRaw,
// textarea clears on success.

'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useId, useState } from 'react';

import { Chip } from '@/components/admin/atoms/Chip';
import { EmptyReason, useEmptyCheck } from '@/components/admin/sections/corpus/EmptyCheck';
import { resolveBtnClass } from '@/lib/admin/btn-styles';
import type { CreateRawInput } from '@/lib/api/admin';
import { usePending } from '@/lib/ui/use-pending';

const SOURCE_OPTIONS = ['claude', 'cursor', 'chatgpt', 'upload', 'obsidian', 'mcp'] as const;
type SourceOption = typeof SOURCE_OPTIONS[number];

type Props = {
  submitting: boolean;
  submitError: string | null;
  onAdd: (input: CreateRawInput) => Promise<boolean>;
};

export function RawDumpBox({ submitting, submitError, onAdd }: Props) {
  const [text, setText] = useState('');
  const [source, setSource] = useState<SourceOption>('claude');
  const id = useId();
  const empty = useEmptyCheck(text);
  const handleAdd = useCallback(async () => {
    const ok = await onAdd({ body: text.trim(), source });
    ok && setText('');
  }, [text, onAdd, source]);
  return (
    <div className="border-y border-dashed border-(--color-rule) py-4 relative">
      <RawDumpHead id={id} />
      <RawDumpTextarea id={id} value={text} onChange={setText} empty={empty} />
      <SourcePicker active={source} onPick={setSource} />
      {/* The button stays enabled (MWG forms); an add in flight makes it pending, so a double press
          does not keep the thought twice. An empty box says why and takes focus. */}
      <RawDumpFooter
        disabled={submitting}
        submitting={submitting}
        error={submitError}
        empty={empty}
        onAdd={empty.guard(() => { void handleAdd(); })}
      />
    </div>
  );
}

type EmptyCheck = ReturnType<typeof useEmptyCheck>;

// The chip's word for a stored source. "mcp" is the owner's own AI client; the chip says so (i18n
// key). The other sources are product names, shown as stored.
const SOURCE_KEY: Partial<Record<SourceOption, 'dumpSourceMcp'>> = { mcp: 'dumpSourceMcp' };

function word(s: SourceOption, t: (k: 'dumpSourceMcp') => string): string {
  const key = SOURCE_KEY[s];
  return key === undefined ? s : t(key);
}

// SourcePicker —— where the thought came from. It is optional (the default is fine), so it waits
// behind "source (optional)" and does not compete with the text and the one button. sm-g-more on the
// words draws ▸ / ▾ from [open].
function SourcePicker({ active, onPick }: { active: SourceOption; onPick: (s: SourceOption) => void }) {
  const t = useTranslations('adminCorpus.raw');
  return (
    <details className="mt-3" data-testid="dump-source">
      <summary className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)">
        <span className="sm-g-more">{t('dumpSource')}</span><span className="ml-2 text-(--color-faint) normal-case">{word(active, t)}</span>
      </summary>
      <div className="sm-corpus-run mt-2" role="group" aria-label={t('dumpOrigin')}>
        {SOURCE_OPTIONS.map((s) => (
          <Chip key={s} active={active === s} onClick={() => onPick(s)}>{word(s, t)}</Chip>
        ))}
      </div>
    </details>
  );
}

// RawDumpHead —— the label holds the box's name only; the hint is a sibling the box points at with
// aria-describedby (inside the label, it joined the box's name).
function RawDumpHead({ id }: { id: string }) {
  const t = useTranslations('adminCorpus.raw');
  return (
    <p className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2">
      <label htmlFor={id}>{t('quickDump')}</label>
      <span id={`${id}-hint`} className="text-(--color-faint)"> · {t('dumpHint')}</span>
    </p>
  );
}

function RawDumpTextarea({ id, value, onChange, empty }: {
  id: string; value: string; onChange: (v: string) => void; empty: EmptyCheck;
}) {
  const t = useTranslations('adminCorpus.placeholder');
  return (
    <textarea
      id={id}
      ref={empty.ref}
      aria-invalid={empty.show}
      aria-describedby={empty.show ? `${id}-hint ${empty.id}` : `${id}-hint`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={t('rawDump')}
      rows={3}
      data-testid="dump-input"
      className="w-full bg-transparent border border-(--color-muted) p-2 text-(--color-ink) placeholder:text-(--color-faint) font-serif text-body"
    />
  );
}

type FooterProps = {
  disabled: boolean;
  submitting: boolean;
  error: string | null;
  empty: EmptyCheck;
  onAdd: () => void;
};

// `disabled` (an add in flight) makes the button pending, not disabled: aria-busy + sm-pending's "…",
// a repeat press ignored, so a double press does not keep the thought twice. The words stay "dump".
// A plain <button>: Btn has no pending state.
function RawDumpFooter({ disabled, error, empty, onAdd }: FooterProps) {
  const t = useTranslations('adminCorpus.raw');
  const pending = usePending(disabled);
  return (
    // The empty reason has its own reserved line before the hint and the button (basis-full +
    // sm-status-line), so it never wraps into the row or moves the button when it appears.
    <div className="flex flex-wrap items-center justify-between mt-3 gap-x-3 gap-y-1">
      <EmptyReason id={empty.id} show={empty.show} className="block sm-status-line basis-full" />
      <FooterHint error={error} />
      {/* There used to be a span here reading "attach media": cursor-pointer, hover color
          change, no onClick. It couldn't be real — the dump box has no entry id yet, so
          there's nothing to attach to. Attaching files happens in the edit form after the
          entry exists (CorpusAssetsPanel). A label dressed up as a button is worse than none:
          the owner clicks it and assumes the attach happened. */}
      <div className="flex items-baseline gap-3">
        <button type="button" {...pending.props(onAdd)} className={`sm-hit sm-pending ${resolveBtnClass('solid')}`}>
          {t('dump')}
        </button>
      </div>
    </div>
  );
}

// FooterHint —— one always-mounted live region; only its text (and colour) changes, so a screen
// reader announces a server error when it arrives.
function FooterHint({ error }: { error: string | null }) {
  const t = useTranslations('adminCorpus.raw');
  const tone = error ? 'text-(--color-accent)' : 'text-(--color-faint)';
  return (
    <span role="status" className={`mono text-meta tracking-[0.06em] ${tone}`}>
      {error ?? t('unindexedHint')}
    </span>
  );
}
