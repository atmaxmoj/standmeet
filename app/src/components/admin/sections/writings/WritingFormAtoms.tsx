// WritingFormAtoms —— small widgets shared by the admin writings Create / Edit forms.
// Pure presentational + each carries its own data-testid for e2e.

'use client';

import { useTranslations } from 'next-intl';
import { useId, type ReactNode, type Ref } from 'react';

import { Btn } from '@/components/admin/atoms/Btn';
import { PickerSearchField } from '@/components/admin/PickerSearchField';
import { SelectField } from '@/components/atoms/SelectField';
import { WritingEditor } from '@/components/writings/editor';
import { currentParent, useParentPicker } from '@/lib/admin/use-parent-picker';
import { ID_INPUT } from '@/lib/ui/identifier-input';
import { usePending } from '@/lib/ui/use-pending';
import type { PendingFile } from '@/lib/writings/upload-asset';

export function WritingFieldRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{children}</div>;
}

export function WritingField({
  label, testid, value, onChange, placeholder, readOnly, inputRef, invalid, describedBy, after, identifier = false,
}: {
  // identifier —— a value typed exactly (the slug): no capitalising, autocorrect or spell-check.
  identifier?: boolean;
  label: string;
  // testid —— a stable slug, decoupled from the (now translated) label so e2e selectors
  // never move with the display language.
  testid: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  // inputRef / invalid / describedBy —— a save needs this field: the form focuses it, marks it, and
  // points it at the line that says what is missing.
  inputRef?: Ref<HTMLInputElement>;
  invalid?: boolean;
  describedBy?: string;
  // after —— right under the input, outside the <label> so it is not part of the name (a refusal).
  after?: ReactNode;
}) {
  return (
    <div>
      <label className="flex flex-col gap-1">
        <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{label}</span>
        <input
          ref={inputRef}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="sm-field-input disabled:opacity-60"
          value={value}
          placeholder={placeholder}
          readOnly={readOnly}
          disabled={readOnly}
          onChange={(e) => onChange(e.target.value)}
          data-testid={testid}
          {...(identifier ? ID_INPUT : {})}
        />
      </label>
      {after}
    </div>
  );
}

export type CoverHue = 'amber' | 'violet' | 'acid';
const COVER_HUES: readonly CoverHue[] = ['amber', 'violet', 'acid'];
function toCoverHue(s: string): CoverHue { return COVER_HUES.find((h) => h === s) ?? 'amber'; }

export function CoverHueSelect({
  value, onChange,
}: { value: CoverHue; onChange: (v: CoverHue) => void }) {
  const t = useTranslations('adminCorpus.writings');
  return (
    <label className="flex flex-col gap-1">
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{t('coverHue')}</span>
      <SelectField
        value={value}
        onChange={(e) => onChange(toCoverHue(e.target.value))}
        testid="writing-field-cover-hue"
      >
        <option value="amber">{t('hueAmber')}</option>
        <option value="violet">{t('hueViolet')}</option>
        <option value="acid">{t('hueAcid')}</option>
      </SelectField>
    </label>
  );
}

// ParentSelect —— the "set parent" dropdown: attaches this writing under another
// one in the reader tree. "— none —" = root.
// The writing itself and its descendants are not offered (a loop); a loop the picker could not see
// is refused by the backend (400) and said under the field.
// allowRoot —— false on an edit of a writing that has a parent: the backend keeps an empty parent
// as "unchanged", so "— top level —" would do nothing there (no API clears a parent yet).
export function ParentSelect({
  value, excludeID, allowRoot, onChange, after,
}: { value: string; excludeID: string; allowRoot: boolean; onChange: (v: string) => void; after?: ReactNode }) {
  const t = useTranslations('adminCorpus');
  const picker = useParentPicker('/writings/', {
    exclude: excludeID, current: currentParent(value, t('writings.currentParent')), labelBy: 'title',
  });
  // A div, not a label: the search box and the select are two controls, each named on its own.
  return (
    <div className="flex flex-col gap-1">
      <span id="writing-parent-label" className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {t('writings.parent')}
      </span>
      <PickerSearchField
        value={picker.query} onChange={picker.setQuery}
        placeholder={t('form.parentSearch')} testid="writing-parent-search"
      />
      {/* The select and its reason share one cell, so the reason sits FieldReason's own 4px under it. */}
      <div>
        <SelectField
          value={value}
          onChange={(e) => onChange(e.target.value)}
          testid="writing-field-parent"
          aria-labelledby="writing-parent-label"
        >
          {allowRoot && <option value="">{t('common.noneRoot')}</option>}
          {picker.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </SelectField>
        {after}
      </div>
    </div>
  );
}

export function WritingBodyField({
  value, onChange, assetURLs, onPending,
}: {
  value: string;
  onChange: (v: string) => void;
  assetURLs?: Record<string, string>;
  onPending?: (p: PendingFile) => void;
}) {
  const t = useTranslations('adminCorpus.common');
  const labelId = useId();
  // A div, not a label element: a label does not name a contenteditable. The editor points at this
  // heading with aria-labelledby instead.
  return (
    <div className="flex flex-col gap-1">
      <span id={labelId} className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {t('body')}
      </span>
      <WritingEditor value={value} onChange={onChange}
        assetURLs={assetURLs} onPending={onPending} labelledBy={labelId} />
    </div>
  );
}

// WritingFormFooter —— rendered in ModalShell's `footer` slot, so the row stays on screen while the
// body scrolls. `onClose` is the shell's guarded close: typed input asks before it is thrown away.
// The submit button: while the save is in flight (uploads, then the post) it is aria-busy +
// sm-pending, and a second press is ignored rather than posting again (lib/ui/use-pending).
export function WritingFormFooter({
  submitLabel, submitTestId, footerLeft, reason, onClose, onSubmit,
}: {
  submitLabel: string;
  submitTestId: string;
  footerLeft?: ReactNode;
  // reason —— the always-mounted line that says what a save still needs.
  reason?: ReactNode;
  onClose: () => void;
  onSubmit: () => Promise<void> | undefined;
}) {
  const t = useTranslations('adminCorpus.common');
  const pending = usePending();
  return (
    <>
      {/* The reason takes a reserved row of its own above the buttons, so it never moves them. */}
      <div className="basis-full order-first">{reason}</div>
      <div className="mr-auto">{footerLeft}</div>
      <Btn kind="ghost" onClick={onClose}>{t('cancel')}</Btn>
      <button
        type="button"
        data-testid={submitTestId}
        {...pending.props(onSubmit)}
        className="sm-hit sm-pending sm-btn sm-btn-solid"
      >
        {submitLabel}
      </button>
    </>
  );
}

export function PublishToggle({
  publish, onTogglePublish,
}: { publish: boolean; onTogglePublish: () => void }) {
  const t = useTranslations('adminCorpus.writings');
  return (
    <label className="sm-hit mono text-meta tracking-[0.14em] uppercase text-(--color-muted) flex items-center gap-2">
      <input
        type="checkbox"
        checked={publish}
        onChange={onTogglePublish}
        data-testid="writing-field-publish"
      />
      {t('publishImmediately')}
    </label>
  );
}
