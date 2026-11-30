// EmbedCreateModal — one modal for both "new embed" and "edit embed".
//
// create: pick a code + label + allowed origins + update hook URL → POST /embeds.
// edit: the code is locked (swapping it would make **another** embed — the tag
//   pasted on the outside site still points at the old code) — only label,
//   allowed origins and the update hook URL are editable, matching what the
//   backend update op accepts.
//
// Form state / save dispatch / copy all live in use-embeds (lib): the presentation
// layer must have no `if`, branch count capped at 3.

'use client';

import { useCallback, useId } from 'react';
import { useTranslations } from 'next-intl';

import { Btn } from '@/components/admin/atoms/Btn';
import { SelectField } from '@/components/atoms/SelectField';
import { ModalShell, useModalClose } from '@/components/admin/modals/ModalShell';
import { CodeSearchField } from '@/components/admin/CodeSearchField';
import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { useFieldError, type FieldError } from '@/components/admin/sections/field-error';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { useAction } from '@/lib/ui/use-action';
import { useCodePicker } from '@/lib/admin/use-codes';
import {
  dispatchEmbedSave, embedModalText, useEmbedForm,
  type EmbedFormHook, type EmbedFormValues, type EmbedView, type SyncMode,
} from '@/lib/admin/use-embeds';
import { usePendingSubmit } from '@/lib/ui/use-pending';

// SAVE_REASON_ID —— the foot's reason line; the field a failed press flags lists it in aria-describedby.
const SAVE_REASON_ID = 'embed-save-reason';

type OnCreate =(codeID: string, values: EmbedFormValues) => Promise<void>;
type OnUpdate = (id: string, values: EmbedFormValues) => Promise<void>;

type Props = {
  existing: EmbedView | null;
  onClose: () => void;
  onCreate: OnCreate;
  onUpdate: OnUpdate;
};

export function EmbedCreateModal({ existing, onClose, onCreate, onUpdate }: Props) {
  const t = useTranslations('adminAccess.embeds.form');
  const form = useEmbedForm(existing);
  const text = embedModalText(t, form.editing);
  // A code another embed already exposes is said under the code picker, which takes focus.
  const codeErr = useFieldError('code', 'embed-code', form.codeID);
  const run = useAction();
  const saveRaw = useSave(existing, form, onCreate, onUpdate);
  const save = () => run(codeErr.guard(saveRaw), { key: 'embed-save' });
  const formId = useId();
  // Save stays pressable (MWG forms): with no code picked, the foot says so and focus goes to the picker.
  const { missing, gate } = useRequiredGate(SAVE_REASON_ID);
  const fields: Required[] = [{ key: 'codeRequired', testid: 'embed-code', value: form.codeID }];
  // A repeat press while the save runs is ignored; the submit shows aria-busy + sm-pending. The save's
  // promise decides how long; a missing code starts nothing, so the submit is not busy.
  const { busy, onSubmit } = usePendingSubmit(() => gate(fields, save));
  return (
    <ModalShell
      onClose={onClose} kicker={text.kicker} title={text.title} maxWidth={620}
      footer={<Footer formId={formId} save={text.save} missing={missing} busy={busy} />}
    >
      <form id={formId} data-testid="embed-form" className="px-6 py-6 space-y-8" onSubmit={onSubmit}>
        {existing ? <LockedCode embed={existing} /> : <CodePicker form={form} err={codeErr} />}
        <LabelField form={form} />
        <OriginsField form={form} />
        <SyncModeField form={form} />
        {form.syncMode === 'copy' && <HookField form={form} />}
      </form>
    </ModalShell>
  );
}

function useSave(
  existing: EmbedView | null,
  form: EmbedFormHook,
  onCreate: OnCreate,
  onUpdate: OnUpdate,
) {
  return useCallback(
    () => dispatchEmbedSave(existing, form, onCreate, onUpdate),
    [existing, form, onCreate, onUpdate],
  );
}

// CodePicker —— create only: active codes that no embed exposes yet (code_id is unique on
// embeds), newest first, searched on the server.
function CodePicker({ form, err }: { form: EmbedFormHook; err: FieldError }) {
  const t = useTranslations('adminAccess.embeds.form');
  const picker = useCodePicker({ embed: 'none' });
  const hintId = useId();
  // A div, not a label: the search field brings its own <label>, and labels cannot nest. The select
  // is named by the kicker (aria-labelledby).
  return (
    <div className="space-y-2">
      <FieldKicker text={t('codeField')} id={`${hintId}-name`} />
      <CodeSearchField value={picker.query} onChange={picker.setQuery} testid="embed-code-search" />
      {/* The select, its reason and its hint share one cell: each line sits its own 4px under the last. */}
      <div>
        <SelectField
          className="w-full" value={form.codeID} testid="embed-code" aria-describedby={hintId}
          aria-labelledby={`${hintId}-name`}
          onChange={(e) => form.setCodeID(e.target.value)}
        >
          <option value="">{t('codePlaceholder')}</option>
          {picker.page.items.map((c) => (
            // The code's own label first — "app-xgydw3" means nothing until you read what it is for.
            <option key={c.id} value={c.id}>{optionText(c.label, c.code)}</option>
          ))}
        </SelectField>
        <FieldReason id={err.reasonId} text={err.reason} />
        <p id={hintId} className="sm-field-hint">{t('codeHint')}</p>
      </div>
    </div>
  );
}

// Every hint below is the shared .sm-field-hint, outside its label (inside, it joined the field's
// accessible name), in the field's own wrapper with no gap: its 4px margin is the space (MWG forms).

// optionText —— "Backend engineer at Acme — app-aqflmq". An application code's label starts with
// its kind ("app · "); the code itself already says that, so the kind is dropped.
function optionText(label: string, code: string): string {
  const name = label.replace(/^\w+ · /, '');
  return name === '' ? code : `${name} — ${code}`;
}

// LockedCode —— edit: the code is locked. Swapping it = another embed; the tag pasted on the
// outside site still points at the old code.
function LockedCode({ embed }: { embed: EmbedView }) {
  const t = useTranslations('adminAccess.embeds.form');
  const hintId = useId();
  return (
    <div>
      <label className="block space-y-2">
        <FieldKicker text={t('codeField')} />
        <SelectField
          className="w-full" value={embed.code_id} testid="embed-code" onChange={() => undefined} disabled
          aria-describedby={hintId}
        >
          <option value={embed.code_id}>{embed.code}</option>
        </SelectField>
      </label>
      <p id={hintId} className="sm-field-hint">{t('codeHint')}</p>
    </div>
  );
}

function LabelField({ form }: { form: EmbedFormHook }) {
  const t = useTranslations('adminAccess.embeds.form');
  const hintId = useId();
  return (
    <div>
      <label className="block space-y-2">
        <FieldKicker text={t('labelField')} />
        <input
          type="text" data-testid="embed-label" value={form.label}
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(e) => form.setLabel(e.target.value)} aria-describedby={hintId}
          placeholder={t('labelPlaceholder')} className="sm-field-input"
        />
      </label>
      <p id={hintId} className="sm-field-hint">{t('labelHint')}</p>
    </div>
  );
}

function OriginsField({ form }: { form: EmbedFormHook }) {
  const t = useTranslations('adminAccess.embeds.form');
  const helpId = useId();
  return (
    <div>
      <label className="block space-y-2">
        <FieldKicker text={t('originsField')} />
        <textarea
          data-testid="embed-origins" value={form.origins} rows={3}
          onChange={(e) => form.setOrigins(e.target.value)}
          placeholder={t('originsPlaceholder')} aria-describedby={`${helpId}-hint ${helpId}`}
          className="sm-field-input font-mono text-meta resize-y"
        />
      </label>
      <p id={`${helpId}-hint`} className="sm-field-hint">{t('originsHint')}</p>
      <p id={helpId} className="sm-field-hint">{t('originsHelp')}</p>
    </div>
  );
}

const SYNC_MODES: readonly SyncMode[] = ['live', 'copy'];

// SyncModeField —— how the site behind the embed keeps up with the corpus: live (it reads per
// request) or copy (it keeps a copy, and the update hook below tells it what changed).
function SyncModeField({ form }: { form: EmbedFormHook }) {
  const t = useTranslations('adminAccess.embeds.form');
  const helpId = useId();
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2"><FieldKicker text={t('syncModeField')} /></legend>
      {SYNC_MODES.map((m) => (
        // The mode's name and its help stack in one column that takes the row: side by side, the
        // name was squeezed into a ~50px column on a phone and broke over three lines. The help sits
        // outside the label (inside, it joined the radio's name); the radio points at it.
        <div key={m} className="flex min-w-0 flex-col gap-1">
          <label className="sm-hit flex items-center gap-3 text-small">
            <input
              type="radio" name="embed-sync-mode" value={m} data-testid={`embed-sync-mode-${m}`}
              checked={form.syncMode === m} onChange={() => form.setSyncMode(m)}
              aria-describedby={`${helpId}-${m}`} className="shrink-0"
            />
            <span className="mono text-meta text-(--color-ink)">{t(`syncMode.${m}`)}</span>
          </label>
          <p id={`${helpId}-${m}`} className="pl-6 text-small text-(--color-muted)">{t(`syncModeHelp.${m}`)}</p>
        </div>
      ))}
    </fieldset>
  );
}

// HookField —— the Update hook URL (copy mode only): the site that keeps a copy of this embed's
// corpus gets a signed event on every change inside the embed's code scope.
function HookField({ form }: { form: EmbedFormHook }) {
  const t = useTranslations('adminAccess.embeds.form');
  const helpId = useId();
  return (
    <div>
      <label className="block space-y-2">
        <FieldKicker text={t('hookField')} />
        <input
          type="url" data-testid="embed-update-hook-url" value={form.hookURL}
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(e) => form.setHookURL(e.target.value)} aria-describedby={helpId}
          placeholder={t('hookPlaceholder')} className="sm-field-input font-mono text-meta"
        />
      </label>
      <p id={helpId} className="sm-field-hint">{t('hookHelp')}</p>
    </div>
  );
}

function FieldKicker({ text, id }: { text: string; id?: string }) {
  return (
    <span id={id} className="sm-field-label">{text}</span>
  );
}

// Footer —— in the shell's pinned foot; the submit points back at the form with `form=`. The reason
// line is always mounted so its text is announced when it changes. It takes a reserved row of its own
// above the buttons (basis-full + sm-status-line), so a reason appearing never moves them.
function Footer({ formId, save, missing, busy }: {
  formId: string; save: string; missing: Required | null; busy: boolean;
}) {
  const t = useTranslations('adminAccess.embeds.form');
  const close = useModalClose();
  return (
    <>
      <p id={SAVE_REASON_ID} className="basis-full order-first sm-status-line mono text-meta text-(--color-accent)" data-testid="embed-save-reason">
        {missing && t(missing.key)}
      </p>
      <Btn kind="ghost" onClick={close}>{t('cancel')}</Btn>
      <button
        type="submit" form={formId} data-testid="embed-save" aria-busy={busy || undefined}
        className="sm-pending sm-btn sm-btn-solid"
      >
        {save}
      </button>
    </>
  );
}
