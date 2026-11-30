// BlockConfigForm — one form, every block.
//
// `docs/design/plugin/frontend.md` §2: *"a block declares its settings; the admin renders
// them generically."* **No block's name appears in this file**, and that is the test —
// `CalendarBookingPolicy` was a hand-written form for one block's settings, and it drifted
// from the sandboxed copy of the same policy until the host said 18:00 and the sandbox
// used 17:00. A form rendered from the declaration cannot drift from it.
//
// One renderer covers everything because a type, a label and a range are all a form
// needs. A field type this does not recognise falls back to a text box rather than
// refusing to render: the owner can still read and set the value, and adding a new field
// type stays a manifest change rather than a frontend release.

'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import { Toggle } from '@/components/atoms/Toggle';
import {
  useBlockConfig, inputType, asInputValue, editedValues,
  type ConfigField,
} from '@/lib/admin/use-block-config';
import { APIError } from '@/lib/api/api-error';
import { ShownError } from '@/lib/ui/error-text';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';
import { useReportError } from '@/lib/ui/use-report-error';

export function BlockConfigForm({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations('adminIntegrations.blocks');
  const cfg = useBlockConfig();
  const { load } = cfg;
  const report = useReportError();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const run = useAction();

  // Report a failed read instead of swallowing it. `void load(id)` on its own leaves an
  // empty form on screen. A 404 means the block declares no settings: say that in plain words,
  // not the backend's "no such configurable block: <id>". Any other failure goes through report.
  const tb = useTranslations('adminShell.blockSettings');
  useEffect(() => {
    load(id).catch((e: unknown) => report(isNotFound(e) ? new ShownError(tb('none')) : e));
  }, [load, id, report, tb]);

  // The save's own pending state: aria-busy + sm-pending while it runs, a second press ignored.
  const pending = usePending();
  const save = () => run(() => cfg.save(id, editedValues(cfg.fields, edits)),
    { key: `block-config-save:${id}`, success: t('savedToast') }).then(() => setEdits({}));

  const valueOf = (f: ConfigField): string =>
    edits[f.key] ?? asInputValue(f.value);

  return (
    <div
      className="sg-panel sg-rule"
      data-testid={`block-config-${id}`}
    >
      <div className="sg-panel">
        {cfg.fields.map((f) => (
          <Field
            key={f.key}
            field={f}
            value={valueOf(f)}
            onChange={(v) => setEdits((e) => ({ ...e, [f.key]: v }))}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          data-testid="block-config-save"
          {...pending.props(save)}
          className="sm-hit sm-pending sm-btn sm-btn-solid sm-btn-sm"
        >
          {t('save')}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="sm-hit inline-flex items-center mono text-meta text-(--color-muted) hover:text-(--color-ink)"
        >
          {t('close')}
        </button>
      </div>
    </div>
  );
}

function isNotFound(e: unknown): boolean {
  return e instanceof APIError && e.status === 404;
}

type FieldProps = { field: ConfigField; value: string; onChange: (v: string) => void };

// A bool setting is a switch (P-switch); every other type is a text-like input. A checkbox <input>
// bound to `value` never changed it: its value attribute stays "false" whatever the box shows.
function Field(props: FieldProps) {
  return props.field.type === 'bool' ? <BoolField {...props} /> : <InputField {...props} />;
}

// BoolField —— P-switch: the label (serif, ink) on the left, then the switch, named by the label. The
// switch is bound to the value and sends String(checked), which fromInputValue turns back into a bool.
function BoolField({ field, value, onChange }: FieldProps) {
  const labelId = useId();
  const descId = useId();
  const desc = field.description ?? '';
  const on = value === 'true';
  return (
    <div className="sg-row is-center">
      <span id={labelId} className="sg-3 font-serif text-body text-(--color-ink)">{field.label}</span>
      <span id={descId} hidden={desc === ''} className="sg-7 mono text-meta text-(--color-muted)">{desc}</span>
      <span className="sg-ctl">
        <Toggle
          on={on} onToggle={() => onChange(String(!on))} labelledBy={labelId}
          describedBy={desc === '' ? undefined : descId} testid={`block-config-field-${field.key}`}
        />
      </span>
    </div>
  );
}

function InputField({ field, value, onChange }: FieldProps) {
  // A div, not a <label> around everything: inside the label, the description joined the input's
  // name. The label holds the name alone; the input points at the description (aria-describedby).
  const inputId = useId();
  const descId = useId();
  const desc = field.description ?? '';
  return (
    <div className="sg-row">
      <label htmlFor={inputId} className="sg-3 mono text-meta text-(--color-ink)">{field.label}</label>
      <span id={descId} hidden={desc === ''} className="sg-7 mono text-meta text-(--color-muted)">{desc}</span>
      <input
        id={inputId}
        aria-describedby={desc === '' ? undefined : descId}
        data-testid={`block-config-field-${field.key}`}
        type={inputType(field.type)}
        value={value}
        min={field.min}
        max={field.max}
        onChange={(e) => onChange(e.target.value)}
        className="sg-ctl sm-field-input sm-mono"
      />
    </div>
  );
}
