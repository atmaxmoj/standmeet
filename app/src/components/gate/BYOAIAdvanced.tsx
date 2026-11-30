// BYOAIAdvanced — the endpoint and model of the gate's BYOAI form, folded under "advanced".
//
// A visitor with a key knows their provider, not its base URL or a model id (Tesler: the
// system carries that complexity). The provider pick fills the endpoint; the key, once in,
// loads the provider's own model list and the first model is taken (BYOAIPanel). Both fields
// stay one click away for a self-hosted endpoint or a model of the visitor's choice.

'use client';

import { useTranslations } from 'next-intl';

import { ModelLoaderRow } from '@/components/inference/ModelLoaderRow';
import type { ModelListHook } from '@/lib/inference/use-model-list';

const LABEL_CLASS = 'block mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2';

export type AdvancedProps = {
  endpoint: string;
  onEndpoint: (v: string) => void;
  endpointPlaceholder: string;
  // endpointId / endpointAria —— the endpoint field's id (a press that finds no endpoint focuses it)
  // and its invalid state, described by the status line beside the submit.
  endpointId: string;
  endpointAria: FieldAria;
  model: string;
  onModel: (v: string) => void;
  models: ModelListHook;
  onLoad: () => void;
  loadDisabled: boolean;
  // modelId / modelAria —— the model field's id (a press that finds no model focuses it) and its
  // invalid state, described by the status line beside the submit.
  modelId: string;
  modelAria: FieldAria;
};

type FieldAria = { 'aria-invalid': boolean; 'aria-describedby'?: string };

export function BYOAIAdvanced(p: AdvancedProps) {
  const t = useTranslations('gate.byoai');
  return (
    <details className="sm-byoai-advanced" data-testid="byoai-advanced">
      <summary className="sm-hit">
        <span className="sm-g-more">{t('advanced')}</span>
        <span className="sm-byoai-advanced-value">{p.model}</span>
      </summary>
      <div className="pt-3">
        {/* No "model pending" line here: ModelLoaderRow already says "enter your API key first" at the field. */}
        <EndpointRow
          value={p.endpoint} onChange={p.onEndpoint} placeholder={p.endpointPlaceholder}
          id={p.endpointId} aria={p.endpointAria}
        />
        <ModelRow
          value={p.model} onChange={p.onModel}
          models={p.models} onLoad={p.onLoad} loadDisabled={p.loadDisabled}
          id={p.modelId} aria={p.modelAria}
        />
      </div>
    </details>
  );
}

function EndpointRow({
  value, onChange, placeholder, id, aria,
}: { value: string; onChange: (v: string) => void; placeholder: string; id: string; aria: FieldAria }) {
  const t = useTranslations('gate.byoai');
  return (
    <>
      <label htmlFor={id} className={LABEL_CLASS}>{t('endpoint')}</label>
      <div className="sm-underline-wrap flex items-baseline gap-3 border-b border-(--color-muted) pb-1 mb-5">
        <input
          id={id} {...aria}
          type="url"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          data-testid="byoai-endpoint"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="sm-underline-bare flex-1 bg-transparent mono py-2 text-(--color-ink) placeholder:text-(--color-faint) text-small tracking-[0.02em]"
        />
      </div>
    </>
  );
}

const MODEL_INPUT_CLASS =
  // basis-64: the row wraps, so on a phone the field keeps a line of its own and `LOAD MODELS`
  // drops under it, instead of the field shrinking until its placeholder is cut mid-word.
  'sm-underline-bare flex-1 basis-64 min-w-0 bg-transparent mono py-2 text-(--color-ink) ' +
  'placeholder:text-(--color-faint) text-small tracking-[0.02em]';

function ModelRow({
  value, onChange, models, onLoad, loadDisabled, id, aria,
}: {
  value: string; onChange: (v: string) => void;
  models: ModelListHook; onLoad: () => void; loadDisabled: boolean;
  id: string; aria: AdvancedProps['modelAria'];
}) {
  const t = useTranslations('gate.byoai');
  // The visible label names the model field itself: ModelLoaderRow gives its input / select this id.
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>{t('model')}</label>
      <ModelLoaderRow
        value={value} onChange={onChange}
        models={models} onLoad={onLoad}
        testidPrefix="byoai" fieldId={id} fieldAria={aria}
        loadDisabled={loadDisabled}
        // flex-wrap: `LOAD MODELS` sits beside the input, and this panel also lives in the
        // reader's 380px right rail — without wrapping, the button is clipped out of reach.
        className="sm-underline-wrap flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-(--color-muted) pb-1"
        inputClassName={MODEL_INPUT_CLASS}
      />
    </div>
  );
}
