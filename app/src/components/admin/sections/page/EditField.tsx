// EditField — label + input/textarea. When multiline=N, renders a textarea.

import { useId } from 'react';

type Props = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  monoHint?: string;
  multiline?: number;
  testid?: string;
};

// The control's own wiring: its id (the label's htmlFor) and its hint's id (aria-describedby).
type Wiring = { id: string; hintId?: string };

export function EditField(props: Props) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    // The visible label names the field (MWG forms: every control has a label); the hint sits
    // beside it, outside the label, and describes the field (aria-describedby), so the field's
    // accessible name stays the label alone.
    <div className="block">
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) mb-2 flex items-baseline gap-2 flex-wrap">
        <label htmlFor={id}>{props.label}</label>
        <Hint id={hintId} text={props.monoHint} />
      </div>
      <FieldInput {...props} id={id} hintId={props.monoHint ? hintId : undefined} />
    </div>
  );
}

function Hint({ id, text }: { id: string; text?: string }) {
  return text
    ? <span id={id} className="text-(--color-faint) normal-case tracking-[0.06em]">· {text}</span>
    : null;
}

function FieldInput(props: Props & Wiring) {
  return props.multiline
    ? <FieldTextarea
        rows={props.multiline} value={props.value} id={props.id} hintId={props.hintId}
        onChange={props.onChange} placeholder={props.placeholder} testid={props.testid}
      />
    : <FieldSingleLine
        value={props.value} onChange={props.onChange} id={props.id} hintId={props.hintId}
        placeholder={props.placeholder} testid={props.testid}
      />;
}

function FieldTextarea({
  rows, value, onChange, placeholder, testid, id, hintId,
}: {
  rows: number; value: string; onChange: (v: string) => void;
  placeholder?: string; testid?: string;
} & Wiring) {
  return (
    <textarea
      id={id}
      aria-describedby={hintId}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      data-testid={testid}
      className="sm-field-input resize-none"
    />
  );
}

function FieldSingleLine({
  value, onChange, placeholder, testid, id, hintId,
}: {
  value: string; onChange: (v: string) => void;
  placeholder?: string; testid?: string;
} & Wiring) {
  return (
    <input
      id={id}
      aria-describedby={hintId}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      data-testid={testid}
      className="sm-field-input"
    />
  );
}
