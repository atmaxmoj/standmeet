// CreateCodeFields — the field block for CodeCreateModal. A.3-IAM-5: a code only
// carries assumed_role_id; the old permissions / skills / agent-skills pickers are
// all removed — ACL / block gating is entirely derived from the role.

import { useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { CodeBundlePicker } from '@/components/admin/modals/CodeBundlePicker';
import { CodePromptPicker } from '@/components/admin/modals/CodePromptPicker';
import { CodeProviderPicker } from '@/components/admin/modals/CodeProviderPicker';
import { CodeRolePicker } from '@/components/admin/modals/CodeRolePicker';
import type { FieldError } from '@/components/admin/sections/field-error';
import type { CodeFormHook } from '@/lib/admin/use-code-form';
import { useFocusAfterRemoveOrAdd } from '@/lib/ui/focus-after-remove-or-add';

// CodeFieldErrs —— a save the server refused for the code or the address (already used): the reason
// sits right under that field (useFieldError in CodeCreateModal).
export type CodeFieldErrs = { code: FieldError; slug: FieldError };

type Props = { form: CodeFormHook };
type ErrProps = Props & { err: FieldError };
const FORM_NS = 'adminAccess.codeUi.form';
type EditingProps = { form: CodeFormHook; editing: boolean; errs: CodeFieldErrs };

// The form a newcomer reads is three questions: for whom, how many people, until when — plus the
// code they will hand over, and a note for themselves. The rest waits behind two named
// disclosures: "limits" (questions per person, meetings, address; open by default when editing)
// and "how the AI behaves" (tools, prompt, provider, suggested questions).
export function CreateCodeFields({ form, editing, errs }: EditingProps) {
  const t = useTranslations('adminAccess');
  return (
    // Bottom padding the height of the sticky footer (reason · cancel · create on a phone), so the
    // last field scrolls clear of it.
    <div className="space-y-6">
      <ShortForm form={form} editing={editing} errs={errs} />
      <ReadsSlot form={form} editing={editing} />
      <PurposeSlot form={form} editing={editing} />
      <details className="sm-code-more" open={editing}>
        <summary className="sm-code-more-summary"><span className="sm-g-more">{t('codes.moreLimits')}</span></summary>
        <div className="space-y-6 pt-6">
          <LimitsField form={form} />
          <SlugInput form={form} err={errs.slug} />
        </div>
      </details>
      <BehaviourSlot form={form} editing={editing} />
    </div>
  );
}

function ShortForm({ form, editing, errs }: EditingProps) {
  return (
    // The modal's own grid: one column on a phone (each field full width, its label above it), two
    // from `sm`.
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:items-end">
      <LabelSlot form={form} editing={editing} />
      <PeopleInput form={form} />
      <ExpiresInput form={form} />
      <CodeSlot form={form} editing={editing} errs={errs} />
    </div>
  );
}

type SlotProps = { form: CodeFormHook; editing: boolean };

function LabelSlot({ form, editing }: SlotProps) {
  return editing ? null : <LabelInput form={form} />;
}

function CodeSlot({ form, editing, errs }: EditingProps) {
  return editing ? null : <CodeInput form={form} err={errs.code} />;
}

function PurposeSlot({ form, editing }: SlotProps) {
  return editing ? null : <PurposeInput form={form} />;
}

// What the code can read is one of the questions a newcomer asks, so it sits in view, not under
// "more choices".
function ReadsSlot({ form, editing }: SlotProps) {
  return editing ? null : <CodeRolePicker form={form} />;
}

// BehaviourSlot —— "how the AI behaves": tools (a group), prompt, provider, suggested questions.
// Set when the code is made; the code card edits them afterwards.
function BehaviourSlot({ form, editing }: SlotProps) {
  const t = useTranslations('adminAccess');
  return editing ? null : (
    <details className="sm-code-more">
      <summary className="sm-code-more-summary"><span className="sm-g-more">{t('codes.moreBehaviour')}</span></summary>
      <div className="space-y-6 pt-6">
        <CodeBundlePicker form={form} />
        <CodePromptPicker form={form} />
        <CodeProviderPicker form={form} />
        <QuestionsField form={form} />
      </div>
    </details>
  );
}

function LabelInput({ form }: Props) {
  // aria-invalid starts false (an empty required field is not announced as invalid on arrival) and
  // turns true when a submit finds it blank; typing a valid name clears it.
  const [invalid, setInvalid] = useState(false);
  const t = useTranslations(FORM_NS);
  return (
    <label className="block sm:col-span-2">
      <FieldKicker text={t('forWhom')} />
      <input
        type="text"
        data-testid="code-label"
        autoCapitalize="none" autoCorrect="off" spellCheck={false}
        // Native constraint (MWG forms): "create code" stays enabled; a blank or spaces-only name
        // stops the submit, focuses this field and says why.
        required
        pattern=".*\S.*"
        aria-invalid={invalid}
        onInvalid={() => setInvalid(true)}
        value={form.values.label}
        onChange={(e) => { form.setLabel(e.target.value); setInvalid(invalid && !e.target.validity.valid); }}
        placeholder={t('forWhomPlaceholder')}
        className="sm-field-input"
      />
    </label>
  );
}

// One cell: the hint sits right under its own field at every width, not as far from it as from the
// next field (the bare fragment made label and hint two cells of the short form's grid). A grid,
// not a flex column: QuotaInput's label is self-end, which in a flex column pushed it to the right.
// No gap: the hint's own 4px margin (.sm-field-hint) is the space, as under every other field, so
// the sm:items-end row starts this cell level with its neighbour.
function PeopleInput({ form }: Props) {
  const t = useTranslations(FORM_NS);
  return (
    <div className="grid">
      <QuotaInput
        label={t('howManyPeople')}
        testid="code-max-members"
        placeholder={t('peoplePlaceholder')}
        hint={t('noLimit')}
        value={form.values.maxMembers}
        onChange={form.setMaxMembers}
      />
    </div>
  );
}

function PurposeInput({ form }: Props) {
  const t = useTranslations('adminAccess');
  return (
    <HintedField
      label={t('codes.purposeLabel')} hint={t('codeUi.form.purposeHint')}
      render={(hintId) => (
        <input
          type="text"
          value={form.values.purpose}
          onChange={(e) => form.setPurpose(e.target.value)}
          placeholder={t('codeUi.form.purposePlaceholder')}
          aria-describedby={hintId}
          className="sm-field-input"
        />
      )}
    />
  );
}

// HintedField —— the label holds the field's name only. The hint is a span outside the label, and
// the control points at it with aria-describedby (QuotaInput pattern, MWG forms). `after` sits
// right under the control, above the hint (a refusal reason).
function HintedField({ label, hint, render, after }: {
  label: string; hint: string; render: (hintId: string) => ReactNode; after?: ReactNode;
}) {
  const hintId = useId();
  return (
    <div className="block">
      <label className="block">
        <FieldKicker text={label} />
        {render(hintId)}
      </label>
      {after}
      <span id={hintId} className="sm-field-hint block">{hint}</span>
    </div>
  );
}

function CodeInput({ form, err }: ErrProps) {
  const t = useTranslations(FORM_NS);
  return (
    <div className="sm:col-span-2">
      <HintedField
        label={t('codeTheyType')} hint={t('codeHint')}
        after={<FieldReason id={err.reasonId} text={err.reason} />}
        render={(hintId) => (
          <input
            type="text"
            data-testid="code-input"
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={form.values.code}
            onChange={(e) => form.setCode(e.target.value)}
            placeholder={t('codePlaceholder')}
            aria-describedby={hintId}
            className="sm-field-input sm-mono uppercase"
          />
        )}
      />
    </div>
  );
}

// SlugInput —— where a visitor lands after redeeming the code: /c/<slug>. Editable after issue too.
function SlugInput({ form, err }: ErrProps) {
  const t = useTranslations(FORM_NS);
  return (
    <HintedField
      label={t('ownAddress')} hint={t('slugHint')}
      after={<FieldReason id={err.reasonId} text={err.reason} />}
      render={(hintId) => (
        <input
          type="text"
          data-testid="code-slug"
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          value={form.values.slug}
          onChange={(e) => form.setSlug(e.target.value)}
          placeholder={t('slugPlaceholder')}
          aria-describedby={hintId}
          className="sm-field-input sm-mono"
        />
      )}
    />
  );
}

// ExpiresInput —— the last day the code works; blank = never. Editable after issue too.
function ExpiresInput({ form }: Props) {
  const t = useTranslations(FORM_NS);
  return (
    <HintedField
      label={t('untilWhen')} hint={t('untilHint')}
      render={(hintId) => (
        <input
          type="date"
          data-testid="code-expires"
          value={form.values.expires}
          onChange={(e) => form.setExpires(e.target.value)}
          aria-describedby={hintId}
          className="sm-field-input sm-mono"
        />
      )}
    />
  );
}

function LimitsField({ form }: Props) {
  const t = useTranslations(FORM_NS);
  return (
    // The modal's own two columns. Each field is two subgrid rows: the label (aligned to the row's
    // bottom, so a label that wraps does not push its input below its neighbour's) and its hint.
    // The hint has its own row, so both inputs' underlines stay level. No row gap: the hint's own
    // 4px margin is the space under its field.
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
      <div className="grid grid-rows-subgrid row-span-2 gap-y-0">
        <QuotaInput
          label={t('questionsPerPerson')}
          testid="code-max-turns"
          placeholder={t('turnsPlaceholder')}
          hint={t('noLimit')}
          value={form.values.maxTurns}
          onChange={form.setMaxTurns}
        />
      </div>
      <div className="grid grid-rows-subgrid row-span-2 gap-y-0">
        <QuotaInput
          label={t('meetings')}
          testid="code-max-bookings"
          placeholder={t('bookingsPlaceholder')}
          hint={t('bookingsHint')}
          value={form.values.maxBookings}
          onChange={form.setMaxBookings}
        />
      </div>
    </div>
  );
}

// QuotaInput — three quota fields side by side. **The condition goes in the hint,
// not the placeholder** (UX-88): a placeholder is an **example**, not an explanation —
// it disappears the moment you type, and this field is only ~220px wide, so
// `e.g. 3 (role must have calendar.book skill)` gets clipped on screen to
// `e.g. 3 (role must have cal`, **cutting off exactly the condition itself**.
// The same shape (UX-49) showed up once before in the role's trigger-word field.
function QuotaInput({
  label, testid, placeholder, hint, value, onChange,
}: {
  label: string;
  testid: string;
  placeholder: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  // The hint sits outside the <label> (inside it, it joined the field's accessible name); the input
  // points at it with aria-describedby (MWG forms).
  // A fragment: in LimitsField the caller's subgrid cell puts label and hint on two rows.
  const hintId = useId();
  return (
    <>
      <label className="block self-end">
        <FieldKicker text={label} />
        <input
          type="number"
          min={1}
          inputMode="numeric"
          data-testid={testid}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-describedby={hint === undefined ? undefined : hintId}
          className="sm-field-input sm-mono"
        />
      </label>
      {hint !== undefined && <span id={hintId} className="sm-field-hint block">{hint}</span>}
    </>
  );
}

// A question row's key: stable across a remove, so the removed row unmounts (and focus moves on
// from it), not the last one. A row the form adds on its own (reset) gets its position.
let questionSeq = 0;
const nextQuestionKey = () => ++questionSeq;

function QuestionsField({ form }: Props) {
  const list = useId();
  const [keys, setKeys] = useState<number[]>(() => form.values.suggested.map(nextQuestionKey));
  const add = () => { setKeys((k) => [...k, nextQuestionKey()]); form.addQ(); };
  const remove = (i: number) => { setKeys((k) => k.filter((_, j) => j !== i)); form.removeQ(i); };
  return (
    <div>
      <QuestionsHead list={list} onAdd={add} />
      <div className="space-y-2">
        {form.values.suggested.map((q, i) => (
          <QuestionRow key={keys[i] ?? -1 - i} list={list} idx={i} value={q} form={form} onRemove={remove} />
        ))}
      </div>
    </div>
  );
}

function QuestionsHead({ list, onAdd }: { list: string; onAdd: () => void }) {
  const t = useTranslations('adminShell.codeModal');
  const f = useTranslations(FORM_NS);
  return (
    <div className="flex items-baseline justify-between mb-2">
      <FieldKicker text={f('suggested')} />
      <button
        type="button"
        data-add={list}
        onClick={onAdd}
        className="sm-hit mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
      >
        {t('addQuestion')}
      </button>
    </div>
  );
}

function QuestionRow({
  list, idx, value, form, onRemove,
}: { list: string; idx: number; value: string; form: CodeFormHook; onRemove: (i: number) => void }) {
  const t = useTranslations('adminAccess');
  const id = useId();
  // After the remove, focus goes to the next row's ×, else the previous one's, else "+ add".
  const away = useFocusAfterRemoveOrAdd();
  const num = String(idx + 1).padStart(2, '0');
  return (
    <div data-row={list} className="flex items-baseline gap-3">
      {/* The row's number is its label; the hidden words say what it numbers. */}
      <label htmlFor={id} className="mono text-meta text-(--color-faint) tabular-nums w-5 pt-1">
        <span className="sr-only">{t('codeUi.form.suggestedNum')}{' '}</span>{num}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => form.updateQ(idx, e.target.value)}
        placeholder={t('codeUi.form.questionPlaceholder')}
        className="sm-field-input flex-1 min-w-0 italic"
      />
      <button
        type="button"
        ref={away.ref} data-remove=""
        onClick={() => { away.arm(); onRemove(idx); }}
        aria-label={t('codeNames.removeQuestion', { num })}
        className="sm-hit sm-g-close min-w-6 inline-flex items-center justify-center mono text-meta text-(--color-faint) hover:text-(--color-accent) pt-1"
      />
    </div>
  );
}

function FieldKicker({ text }: { text: string }) {
  return (
    <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2">
      {text}
    </div>
  );
}
