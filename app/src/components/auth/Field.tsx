// Field — smallcaps label + optional hint + the wrapped input. Shared by auth forms.
// The label is a real label element, so clicking it focuses the field and a screen reader names the field
// by it. The hint sits outside the label so it is not read as the name.

import type { ReactNode } from 'react';

type Props = {
  label: string;
  hint?: string;
  // hintId —— the hint's id, for a control that lists it in aria-describedby.
  hintId?: string;
  // htmlFor —— the control's id. Required around a SecretInput: a label that wraps it also wraps
  // its eye button, and the field's name swallowed the button's word ("password show").
  htmlFor?: string;
  children: ReactNode;
};

const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';

export function Field({ label, hint, hintId, htmlFor, children }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <FieldBody label={label} htmlFor={htmlFor}>{children}</FieldBody>
      <FieldHint text={hint} id={hintId} />
    </div>
  );
}

// FieldBody —— with htmlFor the label sits beside the control; without it, it wraps the control.
function FieldBody({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return htmlFor ? (
    <>
      <label htmlFor={htmlFor} className={LABEL}>{label}</label>
      {children}
    </>
  ) : (
    <label className="flex flex-col gap-2">
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

// The hint reads under the field as a sentence: beside a capitalised label it ran into it.
function FieldHint({ text, id }: { text?: string; id?: string }) {
  return text ? <p id={id} className="font-serif text-small text-(--color-muted)">{text}</p> : null;
}
