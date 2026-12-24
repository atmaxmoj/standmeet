// CorpusEntryForm —— the create / edit form shared by wiki / output.
// Fields: title / body / tags (comma-separated). The whole state machine lives in
// lib/admin/use-corpus-form.ts; this file is presentation only.
// After the retrieval redesign the visibility field was dropped — access ACL now
// goes through access_codes.corpus_permissions.

'use client';

import { useState, type ReactNode } from 'react';

import { useTranslations } from 'next-intl';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { RuleRefusal } from '@/components/admin/sections/corpus/RuleRefusal';
import { joinIds, reasonAria, useFieldError, useTakeFailure, type FieldError } from '@/components/admin/sections/field-error';
import { SelectField } from '@/components/atoms/SelectField';
import { PickerSearchField } from '@/components/admin/PickerSearchField';
import {
  appendBlock, dropAssetRef, useCorpusForm, type CorpusFormHook,
} from '@/lib/admin/use-corpus-form';
import type { CorpusEntryInput, PromoteInput } from '@/lib/admin/use-corpus-actions';
import { useParentPicker } from '@/lib/admin/use-parent-picker';
import { usePending } from '@/lib/ui/use-pending';

export interface CorpusEntryFormProps {
  initial?: Partial<CorpusEntryInput>;
  busy: boolean;
  onSubmit: (input: CorpusEntryInput) => void;
  onCancel: () => void;
  submitLabel: string;
  testidPrefix: string;
  // heading —— which half this card owns. **Pass it only when another card with
  // its own submit sits alongside it** (edit mode: the PUBLIC LANDING card below).
  // The tail end of UX-60: two submit boundaries stacked in one scrolling pane —
  // the card below has a name, this one doesn't, so only one side is legible about
  // "which button do I press". The promote / create paths have only one submit,
  // so giving them a heading would just be structure for its own sake.
  heading?: string;
  bodyVisible?: boolean;
  // parentList —— the genre's list path (/corpus/wiki): shows the "attach under" picker over it.
  parentList?: string;
  // renderAssets —— the assets section. It's a callback rather than a plain
  // ReactNode because "insert into body" needs to mutate body, and body's state
  // lives in this form — handing out a write entry point is safer than letting
  // the assets section keep its own copy of body. On create there's no id yet
  // so no assets can attach, hence this prop is optional: callers pass it only
  // in edit mode.
  renderAssets?: (api: CorpusFormAssetsAPI) => ReactNode;
  // failure —— the save's last failure (useCorpusActions().failure). A title already used in that
  // place, or a parent the server refuses, is said under that field, which takes focus.
  failure?: unknown;
}

// CorpusFormAssetsAPI —— what the assets section can do to this form.
//
// The cover goes through the form rather than firing its own request:
// corpus.update **fully replaces** every field other than hero, so sending just
// a cover_image_asset_id would wipe out title and body along with it. So this
// only mutates form state, and it gets submitted together with the body when
// the owner clicks save.
export interface CorpusFormAssetsAPI {
  insertIntoBody: (markdown: string) => void;
  // dropFromBody —— when an asset is dropped, also remove the image referencing
  // it from the body (F-L-50).
  dropFromBody: (assetID: string) => void;
  setCover: (assetID: string) => void;
  coverAssetID: string;
}

export function CorpusEntryForm(props: CorpusEntryFormProps) {
  const form = useCorpusForm(props.initial);
  const bodyVisible = props.bodyVisible !== false;
  const titleErr = useFieldError('name', `${props.testidPrefix}-title`, form.title);
  const parentErr = useFieldError('parent', `${props.testidPrefix}-parent`, form.parentID);
  useTakeFailure(props.failure, [titleErr, parentErr]);
  return (
    <div
      // No box and no rule of its own: the place that shows the form draws the one rule that
      // separates it (under the page header there is already one; a second sat 24px below it).
      className="space-y-4"
      data-testid={`${props.testidPrefix}-form`}
    >
      {props.heading ? (
        <h2 className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">
          {props.heading}
        </h2>
      ) : null}
      <TitleField form={form} testid={props.testidPrefix} err={titleErr} />
      <BodySlot
        form={form} testid={props.testidPrefix}
        visible={bodyVisible} renderAssets={props.renderAssets}
      />
      <MoreFields form={form} testid={props.testidPrefix} withCover={bodyVisible} />
      <CitableField form={form} testid={props.testidPrefix} />
      <ParentSlot form={form} testid={props.testidPrefix} listPath={props.parentList} err={parentErr} />
      <RuleRefusal failure={props.failure} testid={`${props.testidPrefix}-rule-refusal`} />
      <FormActions
        form={form} busy={props.busy} bodyVisible={bodyVisible} submitLabel={props.submitLabel} testid={props.testidPrefix}
        onSubmit={() => props.onSubmit(form.toEntryInput(bodyVisible))}
        onCancel={props.onCancel}
      />
    </div>
  );
}

// BodySlot —— the body field plus the assets section right after it. The two are
// bound together: the assets section's "insert into body" needs to write body,
// and the promote path has no body at all, so there's nowhere for assets to
// attach there either.
function BodySlot(
  { form, testid, visible, renderAssets }: {
    form: CorpusFormHook;
    testid: string;
    visible: boolean;
    renderAssets?: (api: CorpusFormAssetsAPI) => ReactNode;
  },
) {
  const api: CorpusFormAssetsAPI = {
    insertIntoBody: (markdown) => { form.setBody(appendBlock(form.body, markdown)); },
    // dropFromBody —— the other half of insertIntoBody (F-L-50). When an asset
    // is dropped, the reference to it in the body must go too: otherwise it's
    // left behind as a broken image + internal filename on the visitor page,
    // while the owner's panel shows nothing unusual. Body state lives here, so
    // the cleanup belongs here too.
    dropFromBody: (assetID) => { form.setBody(dropAssetRef(form.body, assetID)); },
    setCover: (assetID) => { form.setCoverAssetID(assetID); },
    coverAssetID: form.coverAssetID,
  };
  return visible ? (
    <>
      <BodyField form={form} testid={testid} />
      {renderAssets ? renderAssets(api) : null}
    </>
  ) : null;
}

// MoreFields —— cover line, colour and tags, closed by default: a plain note needs none of them.
// It opens on its own when the note already has one of them, so a saved value is never hidden.
function MoreFields({ form, testid, withCover }: { form: CorpusFormHook; testid: string; withCover: boolean }) {
  const t = useTranslations('adminCorpus.form');
  const [open] = useState(() => `${form.tagsRaw}${form.coverHeadline}${form.coverHue}` !== '');
  return (
    <details open={open} className="flex flex-col gap-4">
      <summary data-testid={`${testid}-more`} className="sm-hit mono text-small text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4 cursor-pointer">
        <span className="sm-g-more">{withCover ? t('moreAll') : t('moreTags')}</span>
      </summary>
      <div className="flex flex-col gap-4 pt-3">
        {withCover ? (
          <HeroFields
            headline={form.coverHeadline} hue={form.coverHue}
            onHeadline={form.setCoverHeadline} onHue={form.setCoverHue}
            testid={testid}
          />
        ) : null}
        <TagsField form={form} testid={testid} />
      </div>
    </details>
  );
}

// HeroFields —— the other two hero fields. The image is picked in the assets
// section (that's the only place you can see what images exist) —
// **this headline text and this hue must sit next to it** — doing only the
// image would leave the owner, after setting a cover, seeing the title bumped
// up to serve as headline with no way to change it. The visitor side renders
// all three.
//
// Exported for raw's use: raw's inline edit form doesn't go through
// CorpusEntryForm (it has no title, its fields differ), but hero is the same
// concern there — hand-copying it there would eventually let the two drift
// apart. Hence the params are narrowed to these four values instead of the
// whole form hook.
// COVER_HUES —— the three literals the backend recognizes (entity/cover.go).
// **Do not translate** — these are values stored in the database, not
// user-facing copy; translating them would break round-tripping to storage.
const COVER_HUES = ['amber', 'violet', 'acid'] as const;

export interface HeroFieldsProps {
  headline: string;
  hue: string;
  onHeadline: (v: string) => void;
  onHue: (v: string) => void;
  testid: string;
}

export function HeroFields(
  { headline, hue, onHeadline, onHue, testid }: HeroFieldsProps,
) {
  const t = useTranslations('adminCorpus.hero');
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3 items-start">
      <label className="block">
        <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) block mb-1">
          {t('headline')}
        </span>
        <input
          type="text"
          value={headline}
          onChange={(e) => onHeadline(e.target.value)}
          spellCheck={false}
          placeholder={t('headlinePlaceholder')}
          data-testid={`${testid}-cover-headline`}
          className="sm-field-input"
        />
      </label>
      <label className="block">
        <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) block mb-1">
          {t('hue')}
        </span>
        <SelectField
          value={hue}
          onChange={(e) => onHue(e.target.value)}
          testid={`${testid}-cover-hue`}
          mono
        >
          <option value="">{t('hueDefault')}</option>
          {COVER_HUES.map((h) => <option key={h} value={h}>{h}</option>)}
        </SelectField>
      </label>
    </div>
  );
}

function ParentSlot(
  { form, testid, listPath, err }: { form: CorpusFormHook; testid: string; listPath?: string; err: FieldError },
) {
  return listPath ? <ParentField form={form} testid={testid} listPath={listPath} err={err} /> : null;
}

export interface PromoteFormProps {
  busy: boolean;
  onSubmit: (input: PromoteInput) => void;
  onCancel: () => void;
  defaultTitle?: string;
  testidPrefix: string;
  failure?: unknown;
}

export function PromoteForm(props: PromoteFormProps) {
  const t = useTranslations('adminCorpus.action');
  return (
    <CorpusEntryForm
      initial={{ title: props.defaultTitle ?? '', body: '' }}
      busy={props.busy} failure={props.failure}
      submitLabel={t('promote')}
      testidPrefix={props.testidPrefix}
      bodyVisible={false}
      onSubmit={(input) => props.onSubmit({
        title: input.title, tags: input.tags,
      })}
      onCancel={props.onCancel}
    />
  );
}

// ─── fields ────────────────────────────────────────────────

// The title is flagged by an empty press (the foot's line) or by the server's refusal (the line
// right under it); it lists whichever lines apply.
function TitleField({ form, testid, err }: { form: CorpusFormHook; testid: string; err: FieldError }) {
  const t = useTranslations('adminCorpus.form');
  const refused = reasonAria(err);
  return (
    <div>
      <label className="block">
        <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) block mb-1">
          {t('title')}
        </span>
        <input
          type="text"
          ref={form.titleRef}
          value={form.title}
          onChange={(e) => form.setTitle(e.target.value)}
          aria-invalid={form.invalid.title || refused.invalid}
          aria-describedby={joinIds(describedBy(form.invalid.title, form.reasonId), refused.describedBy)}
          spellCheck={false}
          data-testid={`${testid}-title`}
          className="sm-field-input sm-field-lg"
        />
      </label>
      <FieldReason id={err.reasonId} text={err.reason} />
    </div>
  );
}

function BodyField({ form, testid }: { form: CorpusFormHook; testid: string }) {
  const t = useTranslations('adminCorpus.common');
  return (
    <label className="block">
      <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) block mb-1">
        {t('body')}
      </span>
      {/* The whole point of this corpus is long-form notes, yet this box used to be
          one of the smallest on the screen (5 rows, ~120px) while FILES / COVER LINE /
          HUE / TAGS / META DESCRIPTION ran all the way down — the proportions were
          backwards (UX-61). Give the body enough rows and let the owner resize it
          themselves: whoever is writing long-form knows how big they need it. */}
      <textarea
        rows={16}
        ref={form.bodyRef}
        value={form.body}
        onChange={(e) => form.setBody(e.target.value)}
        aria-invalid={form.invalid.body}
        aria-describedby={describedBy(form.invalid.body, form.reasonId)}
        spellCheck={false}
        data-testid={`${testid}-body`}
        className="sm-note-body w-full bg-transparent border border-(--color-muted) p-2 font-serif text-body resize-y"
      />
    </label>
  );
}

function TagsField({ form, testid }: { form: CorpusFormHook; testid: string }) {
  const t = useTranslations('adminCorpus.common');
  const tp = useTranslations('adminCorpus.placeholder');
  return (
    <label className="block">
      <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) block mb-1">
        {t('tagsLabel')}
      </span>
      <input
        type="text"
        value={form.tagsRaw}
        onChange={(e) => form.setTagsRaw(e.target.value)}
        spellCheck={false}
        placeholder={tp('tags')}
        data-testid={`${testid}-tags`}
        className="sm-field-input sm-mono"
      />
    </label>
  );
}

function ParentField({
  form, testid, listPath, err,
}: { form: CorpusFormHook; testid: string; listPath: string; err: FieldError }) {
  const t = useTranslations('adminCorpus');
  const picker = useParentPicker(listPath);
  // A div, not a label: the search box and the select are two controls, each named on its own.
  return (
    <div className="block">
      <span id={`${testid}-parent-label`} className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) block mb-1">
        {t('form.parent')}
      </span>
      <PickerSearchField
        value={picker.query} onChange={picker.setQuery}
        placeholder={t('form.parentSearch')} testid={`${testid}-parent-search`}
      />
      <SelectField
        value={form.parentID}
        onChange={(e) => form.setParentID(e.target.value)}
        testid={`${testid}-parent`}
        aria-labelledby={`${testid}-parent-label`}
        className="w-full"
        mono
      >
        <option value="">{t('common.noneRoot')}</option>
        {picker.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </SelectField>
      <FieldReason id={err.reasonId} text={err.reason} />
    </div>
  );
}

interface ActionsProps {
  form: CorpusFormHook;
  busy: boolean;
  bodyVisible: boolean;
  submitLabel: string;
  testid: string;
  onSubmit: () => void;
  onCancel: () => void;
}

function FormActions(props: ActionsProps) {
  const t = useTranslations('adminCorpus.common');
  const missing = missingKey(props.form, props.bodyVisible);
  const pending = usePending(props.busy);
  // Sticky: the save button stays in view while the body is long (grid-corpus.css, .sm-form-foot).
  return (
    <div className="sm-form-foot">
      {/* MWG forms: save stays enabled; a save in flight makes it pending (aria-busy, a repeat press
          ignored, against a double post). A press with a field empty says what is missing here and
          focuses that field, which reads this line once (not live). */}
      <p id={props.form.reasonId} className="sm-status-line mono text-small text-(--color-accent) m-0">
        {reasonText(props.form.tried, missing, t)}
      </p>
      <div className="sm-corpus-tracks justify-end">
      <button
        type="button"
        onClick={props.onCancel}
        className="sm-hit sm-corpus-min1 text-right mono text-meta tracking-[0.12em] text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4"
      >
        {t('cancel')}
      </button>
      <button
        type="button"
        {...pending.props(props.form.guardSubmit(props.bodyVisible, props.onSubmit))}
        data-testid={`${props.testid}-submit`}
        className="sm-hit sm-pending sm-corpus-min2 sm-btn sm-btn-solid sm-btn-sm justify-center"
      >
        {props.submitLabel}
      </button>
      </div>
    </div>
  );
}

const MISSING: Record<string, string> = {
  'true-true': 'needBoth', 'true-false': 'needTitle', 'false-true': 'needBody', 'false-false': '',
};

function missingKey(form: CorpusFormHook, bodyVisible: boolean): string {
  const noTitle = form.title.trim() === '';
  const noBody = bodyVisible && form.body.trim() === '';
  return MISSING[`${noTitle}-${noBody}`] ?? '';
}

// reasonText —— empty until a press found something missing; then what is still missing.
function reasonText(tried: boolean, missing: string, t: (key: string) => string): string {
  return tried && missing ? t(missing) : '';
}

function describedBy(invalid: boolean, id: string): string | undefined {
  return invalid ? id : undefined;
}

// CitableField —— show_as_source (whether the AI lists this as a source under
// its answer, after having read it).
//
// Copy lives in i18n/messages/en.json under corpus.citable.*. That help text
// isn't decoration: being read (whether it enters the AI's context, decided by
// the role/code's corpus URI) and being cited (whether it's listed as a source
// under the answer, i.e. this checkbox) are **not the same thing**. Without
// spelling that out, the owner faces a checkbox with no context and can only
// guess wrong.
function CitableField({ form, testid }: { form: CorpusFormHook; testid: string }) {
  const t = useTranslations('adminCorpus.citable');
  return (
    <div className="flex flex-col gap-1">
      <label className="sm-hit flex items-center sm-corpus-run mono text-meta tracking-[0.06em]">
        <input
          type="checkbox"
          checked={form.citable}
          onChange={(e) => form.setCitable(e.target.checked)}
          data-testid={`${testid}-citable`}
        />
        <span>{t('label')}</span>
      </label>
      <p className="sm-measure font-serif text-small text-(--color-muted)">{t('help')}</p>
    </div>
  );
}
