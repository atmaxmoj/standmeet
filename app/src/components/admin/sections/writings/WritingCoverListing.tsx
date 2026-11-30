// WritingCoverListing —— the part of the essay form that is not the essay: the cover (headline, hue,
// image), the tags and the place it is listed under. One disclosure, "cover and listing", so the
// body is on the first screen of a new essay. It opens by itself when the essay already has any of
// it (an edit), the same way the code dialog's "limits" does.

'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import type { FieldError } from '@/components/admin/sections/field-error';
import { CoverImagePicker } from '@/components/admin/sections/writings/CoverImagePicker';
import {
  WritingField, WritingFieldRow, CoverHueSelect, ParentSelect,
} from '@/components/admin/sections/writings/WritingFormAtoms';
import type { WritingFormValues } from '@/components/admin/sections/writings/WritingForm';
import type { useToast } from '@/lib/ui/toast';
import type { PendingFile } from '@/lib/writings/upload-asset';

interface Props {
  values: WritingFormValues;
  set: <K extends keyof WritingFormValues>(k: K, v: WritingFormValues[K]) => void;
  writingID: string;
  allowRoot: boolean;
  parentErr: FieldError;
  toast: ReturnType<typeof useToast>;
  onPending: (p: PendingFile) => void;
}

function hasAny(v: WritingFormValues): boolean {
  return `${v.coverHeadline}${v.tags}${v.parentID}${v.coverAsset.id}` !== '';
}

export function WritingCoverListing({ values, set, writingID, allowRoot, parentErr, toast, onPending }: Props) {
  const tw = useTranslations('adminCorpus.writingForm');
  const tp = useTranslations('adminCorpus.placeholder');
  const [open] = useState(() => hasAny(values));
  return (
    <details open={open} className="flex flex-col gap-4">
      <summary data-testid="writing-field-more" className="sm-hit mono text-small text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4 cursor-pointer">
        <span className="sm-g-more">{tw('moreCoverListing')}</span>
      </summary>
      <div className="flex flex-col gap-4 pt-3">
        <WritingField label={tw('fieldCoverHeadline')} testid="writing-field-cover-headline"
          value={values.coverHeadline}
          onChange={(v) => set('coverHeadline', v)} placeholder={tp('writingCoverHeadline')} />
        <WritingFieldRow>
          <CoverHueSelect value={values.coverHue} onChange={(v) => set('coverHue', v)} />
          <WritingField label={tw('fieldTags')} testid="writing-field-tags" value={values.tags}
            onChange={(v) => set('tags', v)} placeholder={tp('writingTags')} />
        </WritingFieldRow>
        <ParentSelect value={values.parentID} excludeID={writingID} allowRoot={allowRoot}
          onChange={(v) => set('parentID', v)}
          after={<FieldReason id={parentErr.reasonId} text={parentErr.reason} />} />
        <CoverImagePicker value={values.coverAsset}
          onChange={(v) => set('coverAsset', v)} onPending={onPending} toast={toast} />
      </div>
    </details>
  );
}
