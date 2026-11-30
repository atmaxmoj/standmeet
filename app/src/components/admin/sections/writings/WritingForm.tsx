// WritingForm —— the shared form for admin writings. Create / Edit callers
// share the fields state + atoms; the differences:
//   - Create: slug is editable + has a publish checkbox + onSubmit goes through createWriting
//   - Edit:   slug is readonly + no publish toggle (uses a separate publish endpoint) +
//             onSubmit goes through updateWriting
//
// initial is the prefill value (required for edit, omitted for create), built by the caller.

'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { ModalShell } from '@/components/admin/modals/ModalShell';
import { isBadInput, useFieldError, type FieldError } from '@/components/admin/sections/field-error';
import type { CoverAssetState } from '@/components/admin/sections/writings/CoverImagePicker';
import { EditorSideRail } from '@/components/admin/sections/writings/EditorSideRail';
import { WritingCoverListing } from '@/components/admin/sections/writings/WritingCoverListing';
import {
  WritingField, WritingFieldRow, WritingBodyField,
  WritingFormFooter, PublishToggle,
  type CoverHue,
} from '@/components/admin/sections/writings/WritingFormAtoms';
import type { PendingFile } from '@/lib/writings/upload-asset';
import { focusOrSay } from '@/lib/ui/announce';
import { fieldOf, useErrorText } from '@/lib/ui/error-text';
import { useToast } from '@/lib/ui/toast';
import { useReportError } from '@/lib/ui/use-report-error';

export interface WritingFormValues {
  slug: string;
  title: string;
  excerpt: string;
  bodyMD: string;
  coverHeadline: string;
  coverHue: CoverHue;
  coverAsset: CoverAssetState;
  tags: string;
  parentID: string;
  publish: boolean;
}

// WritingFormSubmit —— values + files pending upload. The caller in
// WritingsSection converts this into a WritingSaveBundle for createWriting / updateWriting.
export interface WritingFormSubmit {
  values: WritingFormValues;
  files: PendingFile[];
}

export const EMPTY_VALUES: WritingFormValues = {
  slug: '', title: '', excerpt: '', bodyMD: '',
  coverHeadline: '', coverHue: 'amber',
  coverAsset: { id: '', url: '' },
  tags: '', parentID: '', publish: true,
};

interface Props {
  heading: string;
  // modalTestId —— lands on the <dialog>.
  modalTestId: string;
  // accessNote —— an edit says who can read the essay, and that saving keeps it (the form has no
  // control for it). A new essay has none.
  accessNote?: string;
  initial: WritingFormValues;
  slugReadOnly: boolean;
  showPublishToggle: boolean;
  submitLabel: string;
  submitTestId: string;
  // writingID —— the writing being edited ('' on create): the "set parent" picker leaves it out,
  // so a writing cannot be its own parent.
  writingID: string;
  // assetURLs —— pre-resolved URL map for standmeet-asset:<id> refs inside the editor body.
  // Empty ({}) on create; passed by the caller from AdminWritingView.asset_urls on edit.
  assetURLs?: Record<string, string>;
  onClose: () => void;
  onSubmit: (s: WritingFormSubmit) => Promise<void>;
}

export function WritingForm(props: Props) {
  const [values, setValues] = useState<WritingFormValues>(props.initial);
  const pendingRef = useRef<PendingFile[]>([]);
  const toast = useToast();
  const tt = useTranslations('adminCorpus.toast');
  const report = useReportError();
  // A slug already used, or a parent the server refuses (in the trash, a loop): said under that
  // field, which takes focus; anything else is reported and the form stays open.
  const errs = {
    slug: useFieldError('slug', 'writing-field-slug', values.slug),
    parent: useFieldError(
      useParentMatch(props.writingID !== '' && values.parentID !== props.initial.parentID),
      'writing-field-parent', values.parentID,
    ),
  };
  const fail = (e: unknown) => errs.slug.take(e) || errs.parent.take(e) || report(e);
  const submit = useSubmitHandler(values, pendingRef, props, toast, fail, tt);
  const check = useWritingCheck(values);
  // The form owns its ModalShell: the button row goes in the shell's `footer` (pinned under the
  // scroller), and cancel gets the shell's guarded close.
  return (
    <ModalShell onClose={props.onClose} title={props.heading} maxWidth={768} testId={props.modalTestId}
      footer={(close) => (
        <WritingFormFooter
          submitLabel={props.submitLabel}
          submitTestId={props.submitTestId}
          footerLeft={props.showPublishToggle
            ? <PublishToggle publish={values.publish}
                onTogglePublish={() => setValues({ ...values, publish: !values.publish })} />
            : null}
          reason={<CheckReason check={check} />}
          onClose={close}
          onSubmit={() => check.guard(submit)}
        />
      )}>
      <div className="p-6 flex flex-col gap-4">
        {props.accessNote ? <p className="m-0 font-serif text-small text-(--color-muted)">{props.accessNote}</p> : null}
        <WritingFormBody values={values} setValues={setValues}
          props={props} toast={toast} pendingRef={pendingRef} check={check} errs={errs} />
      </div>
    </ModalShell>
  );
}

// useParentMatch —— the failures the parent field owns: a coded one (parent in the trash), or the
// backend's uncoded 400 for an edit that moved the parent — the one thing it can mean there is a
// loop (the writing put under its own descendant). BundlePanel's bundle-name match is the pattern.
function useParentMatch(parentChanged: boolean) {
  const errText = useErrorText();
  const t = useTranslations('adminShell.errors');
  return useCallback((e: unknown) => (fieldOf(e) === 'parent' ? errText(e) : loopText(e, parentChanged, t('parentCycle'))),
    [errText, t, parentChanged]);
}

function loopText(e: unknown, parentChanged: boolean, text: string): string | null {
  return isBadInput(e) && parentChanged ? text : null;
}

// The two fields a save needs. CHECK maps "slug empty-title empty" to the field to focus first and
// the line that says what is missing.
type NeededField = 'slug' | 'title';
const CHECK: Record<string, { field: NeededField | null; key: string }> = {
  'true-true': { field: 'title', key: 'needBoth' },
  'true-false': { field: 'slug', key: 'needSlug' },
  'false-true': { field: 'title', key: 'needTitle' },
  'false-false': { field: null, key: '' },
};
const NO_CHECK = { field: null, key: '' };

function checkOf(v: WritingFormValues) {
  return CHECK[`${v.slug === ''}-${v.title === ''}`] ?? NO_CHECK;
}

// useWritingCheck —— CREATE / SAVE stays enabled. A press with a field empty says what is missing in
// the foot and focuses that field. Focus moves in an effect, after the reason renders and the field
// names it (aria-describedby), so a screen reader reads the reason (MWG accessible-error-announcement).
function useWritingCheck(values: WritingFormValues) {
  const slugRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const reasonId = useId();
  // press —— the last press: a count (so a repeat press re-focuses) and the field it found empty.
  const [press, setPress] = useState<{ n: number; field: NeededField | null }>({ n: 0, field: null });
  useEffect(() => {
    const refs = { slug: slugRef, title: titleRef };
    press.field && focusOrSay(refs[press.field].current, reasonId);
  }, [press, reasonId]);
  const now = checkOf(values);
  const tried = press.field !== null;
  const guard = (send: () => Promise<void>): Promise<void> | undefined => {
    setPress((p) => ({ n: p.n + 1, field: now.field }));
    return now.field === null ? send() : undefined;
  };
  return {
    slugRef, titleRef, reasonId, guard, tried, missing: now.key,
    invalid: { slug: tried && values.slug === '', title: tried && values.title === '' },
  };
}

type WritingCheck = ReturnType<typeof useWritingCheck>;

// CheckReason —— always mounted and not live, empty until a press found a field missing. Focus
// moving into that field reads it once (the page announcer, when the field already had focus).
function CheckReason({ check }: { check: WritingCheck }) {
  const t = useTranslations('adminPages.writingCheck');
  const text = check.tried && check.missing ? t(check.missing) : '';
  return <p id={check.reasonId} className="sm-status-line mono text-small text-(--color-accent) m-0">{text}</p>;
}

function describedBy(invalid: boolean, id: string): string | undefined {
  return invalid ? id : undefined;
}

// slugAria —— the slug field is flagged by an empty press (the foot's line) or by the server's
// refusal (the line under it); it lists whichever lines apply.
function slugAria(check: WritingCheck, err: FieldError): { invalid: boolean; describedBy?: string } {
  const refused = err.reason !== null;
  const ids = [describedBy(check.invalid.slug, check.reasonId), describedBy(refused, err.reasonId)];
  return { invalid: check.invalid.slug || refused, describedBy: ids.filter(Boolean).join(' ') || undefined };
}

type WritingErrs = { slug: FieldError; parent: FieldError };

// slugOf —— a title as a short name: lower case, accents dropped, every other run of characters a
// dash. A title with no Latin letters gives '' and the owner types the short name.
function slugOf(title: string): string {
  return title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// withTitle —— a new title; on create the short name follows it until the owner edits the short
// name by hand (then it no longer matches the title's and is left alone).
function withTitle(v: WritingFormValues, title: string, slugReadOnly: boolean): WritingFormValues {
  const follows = !slugReadOnly && v.slug === slugOf(v.title);
  return { ...v, title, slug: follows ? slugOf(title) : v.slug };
}

function WritingFormBody({
  values, setValues, props, toast, pendingRef, check, errs,
}: {
  values: WritingFormValues;
  setValues: (v: WritingFormValues) => void;
  props: Props;
  toast: ReturnType<typeof useToast>;
  pendingRef: { current: PendingFile[] };
  check: WritingCheck;
  errs: WritingErrs;
}) {
  const tw = useTranslations('adminCorpus.writingForm');
  const tp = useTranslations('adminCorpus.placeholder');
  const set = <K extends keyof WritingFormValues>(k: K, v: WritingFormValues[K]) =>
    setValues({ ...values, [k]: v });
  const handlePending = (p: PendingFile) => {
    pendingRef.current = [...pendingRef.current.filter((x) => x.id !== p.id), p];
  };
  return (
    <>
      <WritingFieldRow>
        <WritingField label={tw('fieldTitle')} testid="writing-field-title" value={values.title}
          onChange={(v) => setValues(withTitle(values, v, props.slugReadOnly))} placeholder={tp('writingTitle')}
          inputRef={check.titleRef} invalid={check.invalid.title}
          describedBy={describedBy(check.invalid.title, check.reasonId)} />
        <WritingField label={tw('fieldSlug')} testid="writing-field-slug" value={values.slug} identifier
          onChange={(v) => set('slug', v)}
          placeholder={tp('writingSlug')} readOnly={props.slugReadOnly}
          inputRef={check.slugRef} {...slugAria(check, errs.slug)}
          after={<FieldReason id={errs.slug.reasonId} text={errs.slug.reason} />} />
      </WritingFieldRow>
      {/* excerpt is written once, shared by the card / og / cover subline */}
      <WritingField label={tw('fieldExcerpt')} testid="writing-field-excerpt" value={values.excerpt}
        onChange={(v) => set('excerpt', v)} placeholder={tp('writingExcerpt')} />
      {/* Cover, tags and "listed under" wait in one disclosure: the body stays on the first screen. */}
      <WritingCoverListing values={values} set={set} writingID={props.writingID}
        allowRoot={props.writingID === '' || props.initial.parentID === ''}
        parentErr={errs.parent} toast={toast} onPending={handlePending} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2 min-w-0">
          <WritingBodyField value={values.bodyMD}
            onChange={(v) => set('bodyMD', v)}
            assetURLs={props.assetURLs} onPending={handlePending} />
        </div>
        <EditorSideRail bodyMD={values.bodyMD} />
      </div>
    </>
  );
}

type Reporter = (e: unknown) => unknown;
type ToastT = ReturnType<typeof useTranslations<'adminCorpus.toast'>>;

function useSubmitHandler(
  values: WritingFormValues, pendingRef: { current: PendingFile[] },
  props: Props, toast: ReturnType<typeof useToast>, report: Reporter, tt: ToastT,
) {
  return useCallback(async () => {
    await doSubmit(values, pendingRef.current, props, toast, report, tt);
  }, [values, pendingRef, props, toast, report, tt]);
}

// Submit: success → toast + close; failure → report + **keep the form open**
// (the owner may have a long draft in it — don't lose it).
async function doSubmit(
  values: WritingFormValues, files: PendingFile[],
  props: Props, toast: ReturnType<typeof useToast>, report: Reporter, tt: ToastT,
): Promise<void> {
  try {
    await props.onSubmit({ values, files });
    toast.success(tt('writingSaved', { slug: values.slug }));
    props.onClose();
  } catch (e) {
    report(e);
  }
}
