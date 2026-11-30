// CodeCorpusConfig — the **corpus narrowing panel** on a code card (the code-layer piece of
// the corpus category among the three ACL categories).
//
// A role grants an allow-list of what "this audience" can read (shown read-only here); this
// code can further **narrow** it — things "this particular invite" shouldn't see. Typical
// case: a general role grants the whole subjectivity (every stance included), but the code
// handed to an external party takes back `subjectivity://cv` (record notes: real name,
// education, employer).
//
// **Narrowing only**: a glob written here can only make this code read less, never open up
// something the role didn't already grant (pure AND, A.4). So a mistaken entry can at worst
// under-read, never leak.

'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';

import { CorpusScopePicker } from '@/components/admin/sections/corpus/CorpusScopePicker';
import { fetchCodeCorpus, saveCodeCorpus } from '@/lib/admin/use-code-corpus';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

// The block takes columns 8–12 of the card, beside the group picker (3–7).
const BLOCK = 'col-span-full lg:col-span-5 flex flex-col border-t border-(--color-rule) pt-3';
const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-faint)';

// CorpusLoadFailed — say so when the fetch fails, **and don't render the editor**: with
// granted unknown, that list would only mislead, and with denied unknown, saving would wipe
// out a take-back list the owner never even saw. Better to leave this card missing a piece
// than to show a fake one.
function CorpusLoadFailed({ codeLabel }: { codeLabel: string }) {
  const t = useTranslations('adminAccess');
  return (
    <div className={`${BLOCK} gap-1`} data-testid={`code-corpus-error-${codeLabel}`}>
      <span className={LABEL}>
        {t('common.corpus')}
      </span>
      <p className="font-serif text-small text-(--color-accent)">
        {t('codeCorpus.loadError')}
      </p>
    </div>
  );
}

// CorpusState — this card's load state. `error` is a **third** state, not a hollow value of
// loaded: "the role grants nothing" and "the fetch failed" must read differently in the UI
// (F-A-13).
interface CorpusState {
  granted: string[];
  publishedOnly: boolean;
  text: string;
  setText: (v: string) => void;
  loaded: boolean;
  error: boolean;
}

// Sinks — the bundle of setters for useCodeCorpusState (no branching inside the component:
// the presentation layer bans `if`, so the apply* helpers live outside it).
interface Sinks {
  setGranted: (v: string[]) => void;
  setPublishedOnly: (v: boolean) => void;
  setText: (v: string) => void;
  setLoaded: (v: boolean) => void;
  setError: (v: boolean) => void;
}

// applyCorpus — applies the GET result.
function applyCorpus(
  c: { granted: string[]; denied: string[]; publishedOnly: boolean }, s: Sinks,
): void {
  s.setGranted(c.granted);
  s.setPublishedOnly(c.publishedOnly);
  s.setText(c.denied.join('\n'));
  s.setLoaded(true);
}

// applyLoadError — the fetch failed. Does **not** touch granted/text: at this point they're
// meaningless initial values, and rendering them would tell that same lie.
function applyLoadError(s: Sinks): void {
  s.setError(true);
  s.setLoaded(true);
}

// useCodeCorpusState — GETs a code's corpus panel. A load failure must not silently collapse
// to empty (same pattern as use-latest-list's loadError).
function useCodeCorpusState(codeID: string): CorpusState {
  const [granted, setGranted] = useState<string[]>([]);
  const [publishedOnly, setPublishedOnly] = useState(false);
  const [text, setText] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const live = { on: true };
    const sinks: Sinks = { setGranted, setPublishedOnly, setText, setLoaded, setError };
    void fetchCodeCorpus(codeID)
      .then((c) => { live.on && applyCorpus(c, sinks); })
      .catch(() => { live.on && applyLoadError(sinks); });
    return () => { live.on = false; };
  }, [codeID]);
  return { granted, publishedOnly, text, setText, loaded, error };
}

// GrantedList — what the inherited role grants. Renders only when the fetch has **actually
// succeeded**, so what it says here is true (see useCodeCorpusState's error branch).
//
// An empty list has **two** distinct meanings that must read differently: the `public`
// identity has no allow-list at all (it reads whatever the owner has published), while an
// empty list on any other role genuinely means it grants nothing. This used to just say
// `(role grants nothing)` — so a code with public attached was wrongly written up as reading
// nothing, when it plainly reads published entries (a false statement that surfaced after
// F-D-7).
function GrantedList({
  granted, publishedOnly,
}: { granted: readonly string[]; publishedOnly: boolean }) {
  const t = useTranslations('adminAccess');
  return (
    <ul className="mono text-meta text-(--color-muted) flex flex-col gap-1">
      {publishedOnly
        ? <li className="italic">{t('codeCorpus.publishedSlice')}</li>
        : <GrantedGlobs granted={granted} />}
    </ul>
  );
}

// TakenBackHelp — that ~60-word explanation is **collapsed into a disclosure** (UX-88).
//
// It used to be printed fully open on every card: 13 codes on this page meant the same
// paragraph printed 13 times, burying "who can still get in" inside a manual. It explains
// this control itself, so it stays next to the control (not moved to the page header); but a
// person only needs to read it once, so it's collapsed by default. `<details>` is an existing
// disclosure pattern in this product (same as the skills panel's show-prompt).
function TakenBackHelp() {
  const t = useTranslations('adminAccess');
  return (
    <details className="font-serif text-small text-(--color-muted)">
      {/* The native triangle is hidden globally (globals.css); sm-g-more on the words draws ▸ / ▾ from [open]. */}
      <summary className="sm-hit flex items-center mono text-meta text-(--color-faint) cursor-pointer hover:text-(--color-ink)">
        <span className="sm-g-more">{t('codeCorpus.helpSummary')}</span>
      </summary>
      <p className="mt-1">{t('codeCorpus.help')}</p>
    </details>
  );
}

function GrantedGlobs({ granted }: { granted: readonly string[] }) {
  const t = useTranslations('adminAccess');
  return granted.length === 0
    ? <li className="italic">{t('codeCorpus.grantsNothing')}</li>
    : <>{granted.map((g) => <li key={g}>{grantName(g, t)}</li>)}</>;
}

// A whole kind ("wiki://**") reads as its name ("all notes"); anything narrower keeps its address.
function grantName(glob: string, t: ReturnType<typeof useTranslations>): string {
  const key = `codeCorpus.whole.${glob.replace(/:\/\/\*\*$/, '')}`;
  return t.has(key) ? t(key) : glob;
}

export function CodeCorpusConfig({ codeID, codeLabel }: { codeID: string; codeLabel: string }) {
  const t = useTranslations('adminAccess');
  const run = useAction();
  const { granted, publishedOnly, text, setText, loaded, error } = useCodeCorpusState(codeID);
  const byHandID = useId();
  const onSave = useCallback(
    () => run(
      () => saveCodeCorpus(codeID, text.split('\n').map((s) => s.trim()).filter((s) => s !== '')),
      { key: `code-corpus:${codeID}`, success: t('codeCorpus.toast.narrowed', { label: codeLabel }) },
    ),
    [codeID, codeLabel, run, text, t],
  );
  const pending = usePending();
  return loaded && !error ? (
    <div className={`${BLOCK} gap-2`} data-testid={`code-corpus-${codeLabel}`}>
      <span className={LABEL}>
        {t('codeCorpus.inherited')}
      </span>
      <GrantedList granted={granted} publishedOnly={publishedOnly} />
      <span className={`${LABEL} mt-2`}>
        {t('codeCorpus.takenBack')}
      </span>
      <TakenBackHelp />
      {/* Taking back and granting speak the same language (a set of globs), so they share
          the same picker (F-A-14). */}
      <CorpusScopePicker
        value={text.split('\n').map((s) => s.trim()).filter((s) => s !== '')}
        onChange={(next) => setText(next.join('\n'))}
        testid={`code-corpus-picker-${codeLabel}`}
      />
      <label htmlFor={byHandID} className="mono text-meta text-(--color-faint) mt-1">{t('common.byHand')}</label>
      <textarea
        id={byHandID}
        className="border border-(--color-muted) px-3 py-2 bg-(--color-paper) text-small font-mono min-h-12"
        value={text}
        placeholder={'subjectivity://cv'}
        onChange={(e) => setText(e.target.value)}
        data-testid={`code-corpus-denied-${codeLabel}`}
        spellCheck={false}
      />
      <div className="flex justify-end">
        <button
          type="button"
          {...pending.props(onSave)}
          data-testid={`code-corpus-save-${codeLabel}`}
          className="sm-hit sm-pending sm-btn sm-btn-solid sm-btn-sm"
        >
          {t('common.saveCorpus')}
        </button>
      </div>
    </div>
  ) : <CorpusNotLoaded error={error} codeLabel={codeLabel} />;
}

// CorpusNotLoaded —— one role="status" cell, mounted from the first render on (in the block's own
// columns), so a load failure is announced when it appears inside it.
function CorpusNotLoaded({ error, codeLabel }: { error: boolean; codeLabel: string }) {
  return (
    <div role="status" className="col-span-full lg:col-span-5">
      {error ? <CorpusLoadFailed codeLabel={codeLabel} /> : null}
    </div>
  );
}
