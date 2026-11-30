// ModelLoaderRow — model field rendering shared by BYOAIPanel + AIProviderPanel.
//
// Three UI states distinguished by models.state.options:
//   - null    → text <input> + "Load models" button
//   - non-null → <select> dropdown + "↻" re-fetch + "type" switch back to input
//   - loading → the button keeps its words, goes aria-busy and trails sm-pending's "…"
//
// The testid prefix lets each panel decide for itself: byoai passes "byoai",
// admin passes "ai-provider". Corresponding testids:
//   - input:    `{prefix}-model`
//   - select:   `{prefix}-model-select`
//   - load btn: `{prefix}-load-models`
//
// Every caller passes `fieldId` (AIProviderPanel's model row, the gate's BYOAIAdvanced) so its
// visible <label htmlFor> names the input or the select, whichever is showing.
//
// Copy lives in adminShell.modelLoader: visitor.json belongs to the public pages' owner, and every
// namespace loads on every page (i18n/request.ts), so the gate reads it too.

import { useId } from 'react';
import { useTranslations } from 'next-intl';

import { SelectField } from '@/components/atoms/SelectField';
import type { ModelListHook } from '@/lib/inference/use-model-list';
import { usePending } from '@/lib/ui/use-pending';

export type ModelTestidPrefix = 'byoai' | 'ai-provider';

interface RowProps {
  value: string;
  onChange: (v: string) => void;
  models: ModelListHook;
  onLoad: () => void;
  testidPrefix: ModelTestidPrefix;
  /** Outer wrapper className — BYOAI uses baseline+rule styling, admin uses
   *  border-b focus styling. Appearance is left to the caller. */
  className: string;
  inputClassName: string;
  /** loadDisabled — disables "load models" when the model list can't be fetched
   *  (#41: BYOAI can't load models without a key filled in; disable + hint.
   *  Callers that don't pass it default to false, unchanged behavior). */
  loadDisabled?: boolean;
  /** fieldId — the id the input / select takes, so the caller's visible <label htmlFor> names it.
   *  Without it the field falls back to an aria-label (no visible label to point at). */
  fieldId?: string;
  /** fieldAria —— the typed model field's invalid state and the line that says why (the gate marks it
   *  when a press finds no model). */
  fieldAria?: FieldAria;
}

type FieldAria = { 'aria-invalid'?: boolean; 'aria-describedby'?: string };

export function ModelLoaderRow(p: RowProps) {
  return (
    <div className={p.className}>
      <ModelField
        value={p.value} onChange={p.onChange}
        options={p.models.state.options}
        prefix={p.testidPrefix} inputClassName={p.inputClassName} fieldId={p.fieldId} aria={p.fieldAria}
      />
      <ModelActions
        loading={p.models.state.loading} options={p.models.state.options}
        onLoad={p.onLoad} onReset={p.models.reset}
        prefix={p.testidPrefix} loadDisabled={p.loadDisabled ?? false}
      />
    </div>
  );
}

function ModelField({
  value, onChange, options, prefix, inputClassName, fieldId, aria,
}: {
  value: string; onChange: (v: string) => void;
  options: readonly string[] | null;
  prefix: ModelTestidPrefix;
  inputClassName: string;
  fieldId?: string;
  aria?: FieldAria;
}) {
  return options === null
    ? <ModelInput value={value} onChange={onChange} prefix={prefix} inputClassName={inputClassName} fieldId={fieldId} aria={aria} />
    : <ModelSelect value={value} onChange={onChange} options={options} prefix={prefix} fieldId={fieldId} />;
}

// fallbackName —— the aria-label only when no visible label names the field (fieldId unset).
function fallbackName(fieldId: string | undefined, name: string): string | undefined {
  return fieldId === undefined ? name : undefined;
}

function ModelInput({
  value, onChange, prefix, inputClassName, fieldId, aria,
}: {
  value: string; onChange: (v: string) => void;
  prefix: ModelTestidPrefix; inputClassName: string; fieldId?: string; aria?: FieldAria;
}) {
  const t = useTranslations('visitor.modelLoader');
  const tm = useTranslations('adminShell.modelLoader');
  return (
    <input
      type="text"
      id={fieldId}
      aria-label={fallbackName(fieldId, t('pickModel'))}
      {...aria}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={tm('placeholder')}
      data-testid={`${prefix}-model`}
      autoComplete="off"
      spellCheck={false}
      autoCapitalize="none"
      autoCorrect="off"
      className={inputClassName}
    />
  );
}

// ModelSelect — doesn't take inputClassName: that class string mixes layout
// (flex-1) with appearance (underline, font size), and appearance is now owned
// by SelectField. Only the layout half remains — both callers pass flex-1.
function ModelSelect({
  value, onChange, options, prefix, fieldId,
}: {
  value: string; onChange: (v: string) => void;
  options: readonly string[];
  prefix: ModelTestidPrefix; fieldId?: string;
}) {
  const t = useTranslations('visitor.modelLoader');
  return (
    <SelectField
      value={value}
      onChange={(e) => onChange(e.target.value)}
      testid={`${prefix}-model-select`}
      id={fieldId}
      aria-label={fallbackName(fieldId, t('pickModel'))}
      className="flex-1 max-sm:w-full"
      mono
    >
      <option value="">{t('pickModel')}</option>
      {options.map((m) => <option key={m} value={m}>{m}</option>)}
    </SelectField>
  );
}

function ModelActions({
  loading, options, onLoad, onReset, prefix, loadDisabled,
}: {
  loading: boolean; options: readonly string[] | null;
  onLoad: () => void; onReset: () => void;
  prefix: ModelTestidPrefix; loadDisabled: boolean;
}) {
  return options === null
    ? <LoadButton loading={loading} onLoad={onLoad} prefix={prefix} loadDisabled={loadDisabled} />
    : <DropdownActions
        onLoad={onLoad} onReset={onReset} loading={loading}
        prefix={prefix} loadDisabled={loadDisabled}
      />;
}

function loadTitle(loadDisabled: boolean, noKey: string): string | undefined {
  return loadDisabled ? noKey : undefined;
}

// NoKeyNote —— the reason a disabled load/reload button cannot run, as visible text (a `title`
// alone shows only on mouse hover). Tied to the button by aria-describedby.
function describedBy(loadDisabled: boolean, id: string): string | undefined {
  return loadDisabled ? id : undefined;
}

function NoKeyNote({ id, show }: { id: string; show: boolean }) {
  const tm = useTranslations('adminShell.modelLoader');
  return show
    ? <span id={id} className="mono text-meta text-(--color-muted)">{tm('noKey')}</span>
    : null;
}

function LoadButton({
  loading, onLoad, prefix, loadDisabled,
}: {
  loading: boolean; onLoad: () => void;
  prefix: ModelTestidPrefix; loadDisabled: boolean;
}) {
  const noteId = useId();
  const tm = useTranslations('adminShell.modelLoader');
  // While loading, a repeat press is ignored (usePending); only the linked no-key reason disables it.
  const pending = usePending(loading);
  return (
    <>
      <button
        type="button"
        {...pending.props(onLoad)}
        disabled={loadDisabled}
        title={loadTitle(loadDisabled, tm('noKey'))}
        aria-describedby={describedBy(loadDisabled, noteId)}
        data-testid={`${prefix}-load-models`}
        // This is an action, and it used to be `text-(--color-faint)` — the
        // lightest thing on the whole row (UX-76③). Use outline: heavier than
        // the adjacent caption text, but doesn't compete with the submit
        // action (solid) for primacy.
        // Fixed words: aria-busy + sm-pending's trailing "…" say it is loading.
        className="sm-btn sm-btn-outline sm-btn-sm shrink-0 sm-pending"
      >
        {tm('load')}
      </button>
      <NoKeyNote id={noteId} show={loadDisabled} />
    </>
  );
}

function DropdownActions({
  onLoad, onReset, loading, prefix, loadDisabled,
}: {
  onLoad: () => void; onReset: () => void;
  loading: boolean; prefix: ModelTestidPrefix; loadDisabled: boolean;
}) {
  const t = useTranslations('visitor.modelLoader');
  const tm = useTranslations('adminShell.modelLoader');
  const noteId = useId();
  const pending = usePending(loading);
  return (
    <span className="flex flex-wrap items-center gap-x-3 shrink-0">
      <button
        type="button"
        {...pending.props(onLoad)}
        disabled={loadDisabled}
        aria-describedby={describedBy(loadDisabled, noteId)}
        data-testid={`${prefix}-load-models`}
        className="sm-hit inline-flex items-center gap-1 mono text-meta text-(--color-muted) hover:text-(--color-ink) disabled:opacity-40 sm-pending"
      >
        {tm('reload')}
      </button>
      <NoKeyNote id={noteId} show={loadDisabled} />
      <button
        type="button"
        onClick={onReset}
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.12em] uppercase text-(--color-faint) hover:text-(--color-ink)"
      >
        {t('type')}
      </button>
    </span>
  );
}
