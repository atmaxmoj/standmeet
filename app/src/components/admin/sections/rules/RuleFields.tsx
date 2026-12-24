// RuleFields —— the two row shapes of the rule form: a labelled control, and a select over a fixed
// set of values.

'use client';

import type { ReactNode } from 'react';

import { SelectField } from '@/components/atoms/SelectField';
import type { RuleDraft } from '@/lib/admin/writing-rule-draft';

export type PutDraft = (p: Partial<RuleDraft>) => void;

// Field —— one row of the form: its label on two tracks, its control after it.
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="sg-row is-center">
      <span className="sg-label">{label}</span>
      {children}
    </label>
  );
}

// Choice —— a select over a fixed set of values. The values are the rule's own vocabulary (they
// are what a finding and the API say), so they are shown as they are, in mono.
export function Choice({ label, testid, value, values, onPick }: {
  label: string; testid: string; value: string; values: readonly string[]; onPick: (v: string) => void;
}) {
  return (
    <Field label={label}>
      <SelectField className="sg-ctl" mono testid={testid} value={value} onChange={(e) => onPick(e.target.value)}>
        {values.map((v) => <option key={v} value={v}>{v}</option>)}
      </SelectField>
    </Field>
  );
}
