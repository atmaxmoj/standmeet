// BYOAIPanel — gate "no code? BYOAI": left-side explanation + right-side
// provider/key form.
//
// All 4 fields (provider / endpoint / model / key) submit together. The visitor picks a
// provider and pastes a key; endpoint fills from the preset, and the model is taken from the
// provider's own list once the key is in. Endpoint and model sit under "advanced"
// (BYOAIAdvanced: open it to type either by hand). e2e selectors:
// byoai-provider / byoai-endpoint / byoai-model / byoai-key /
// byoai-load-models / byoai-model-select / byoai-submit.
//
// The "did the user edit this" check on provider switch lives in
// lib/inference/provider-form.ts; the load-models state machine lives in
// lib/inference/use-model-list.ts; the three-state model row render lives in
// components/inference/ModelLoaderRow.tsx.

'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  keyStorageAvailable, lookupPreset, PRESETS, type InferencePreset,
} from '@standmeet/sdk-core';

import { SelectField } from '@/components/atoms/SelectField';
import { BYOAIAdvanced } from '@/components/gate/BYOAIAdvanced';
import { KeyRow } from '@/components/gate/BYOAIKeyRow';
import { isValid, ReadyRow, type SlotMsg } from '@/components/gate/BYOAIReadyRow';
import {
  firstMissing, hintOf, invalidAria, markOf, pressOf, reveal, type HintKey, type Need, type Press,
} from '@/components/gate/byoai-blame';
import {
  initialProviderForm, setEndpoint, setModel, switchProvider,
  EMPTY_DEFAULTS, type ProviderFormState,
} from '@/lib/inference/provider-form';
import { useModelList, type ModelListHook } from '@/lib/inference/use-model-list';
import { modelErrorKey } from '@/lib/inference/list-models';
import { postGateHref } from '@/lib/gate/code-panel-logic';
import type { GateHook } from '@/lib/gate/use-gate';
import { usePendingSubmit } from '@/lib/ui/use-pending';

type Props = {
  hook: GateHook;
  handle: string;
};

const INITIAL_PROVIDER = 'anthropic';

function defaultsFor(provider: string) {
  const p = lookupPreset(provider);
  return p ? { endpoint: p.baseUrl } : EMPTY_DEFAULTS;
}

function initialForm(): ProviderFormState {
  return initialProviderForm(INITIAL_PROVIDER, defaultsFor(INITIAL_PROVIDER));
}

export function BYOAIPanel({ hook, handle }: Props) {
  const router = useRouter();
  const [form, setForm] = useState<ProviderFormState>(initialForm);
  const [apiKey, setApiKey] = useState('');
  // modelError — the message `LOAD MODELS` fails with, **kept on this page** (UX-82).
  //
  // It used to go through `toast.error`: the click lands on a button in the BYOAI panel,
  // but `✗ ERR provider does not expose a model list; type model id manually` appears in
  // the **bottom-right corner of the viewport** — attention is on the button, nobody looks
  // there. Everywhere else in this product a rejection is **pinned under the control that
  // failed** (the `/gate` code error, the SSRF rejection in the suppliers modal sits right
  // under the URL field, and the F-G-6 comment in this same file makes the same point).
  // This spot broke that convention, and picked the easiest-to-miss alternative.
  // Worded here from the server's error code, never its English sentence (round 25 T4).
  const [modelError, setModelError] = useState<string | null>(null);
  const tm = useTranslations('gate.byoai.modelErrors');
  // listCode —— the code the last model-list request failed with, read by the press that asked
  // (a blocked endpoint blames the endpoint field, a refused key the key field).
  const listCode = useRef('');
  const onModelError = useCallback((_m: string, code: string) => {
    listCode.current = code;
    setModelError(tm(modelErrorKey(code)));
  }, [tm]);
  const models = useModelList(onModelError);
  // Ask the browser "can this origin store a key" only after mount (F-D-14). The SSR
  // frame assumes a normal deployment, otherwise every https visitor would see a flash
  // of a warning that doesn't apply to them.
  const [canStore, setCanStore] = useState(true);
  // The question the visitor carried (?q=) shows on the gate's first screen when no key can be
  // stored (gate-client HeroQuestion), not down here beside the reason.
  useEffect(() => { setCanStore(keyStorageAvailable()); }, []);

  const onProvider = useCallback((name: string) => {
    setForm((prev) => switchProvider(prev, name, defaultsFor(name)));
    models.reset();
    // On a provider switch, the previous provider's rejection no longer applies —
    // leaving it up would suggest the newly picked provider fails too.
    setModelError(null);
  }, [models]);
  // A new endpoint makes the old endpoint's model-list rejection stale: the slot goes back to the
  // fill hint, which names what is missing now.
  const onEndpoint = useCallback((v: string) => { setForm((p) => setEndpoint(p, v)); setModelError(null); }, []);
  const onModel = useCallback((v: string) => setForm((p) => setModel(p, v)), []);
  // Tesler: the provider's own list names the model. When it arrives and no model is set yet,
  // the first one is taken; the visitor can still change it under "advanced".
  const options = models.state.options;
  useEffect(() => setForm((p) => firstModel(p, firstOf(options))), [options]);
  const onKeyBlur = useCallback(
    () => autoLoad(models, { provider: form.provider, endpoint: form.endpoint, key: apiKey }),
    [models, form.provider, form.endpoint, apiKey],
  );
  // press —— presses that found something missing, and the field each blamed (the SDK ByokPanel
  // firstMissing / reveal pattern). The button is never greyed to block an unfinished form; a press
  // blames the first missing field in form order — key, then endpoint, then model (the model only
  // after asking the provider's list). That field turns invalid, is described by the status line,
  // and takes focus after the render that marked it, with "advanced" opened when it holds the field
  // (MWG accessible-error-announcement). The line says what to fill in.
  const [press, setPress] = useState<Press>({ n: 0, need: '' });
  // LOAD MODELS with no key is a press that blames the key, like a submit (marked, focused, said once).
  const blameKey = useCallback(() => setPress((p) => ({ n: p.n + 1, need: 'key', load: true })), []);
  const load = useLoadOrPoint(models, { provider: form.provider, endpoint: form.endpoint, key: apiKey }, setModelError, blameKey);
  const tried = press.n > 0;
  const endpointId = useId();
  const modelId = useId();
  const values = { key: apiKey, endpoint: form.endpoint, model: form.model, '': '' };
  const mark = markOf(press, firstMissing(apiKey, form.endpoint, form.model), values);
  const blameId = { key: load.keyId, endpoint: endpointId, model: modelId, '': '' }[press.need];
  const statusId = `${load.keyId}-status`;
  useEffect(() => reveal(blameId, statusId), [press, blameId, statusId]);
  // usePendingSubmit ignores a repeat press while the session starts; the button is never disabled.
  const { onSubmit } = usePendingSubmit(useCallback(async () => {
    listCode.current = '';
    const model = await modelOrFirst(form.model, models, { provider: form.provider, endpoint: form.endpoint, key: apiKey });
    const now = { key: apiKey, endpoint: form.endpoint, model, '': '' };
    setPress((p) => pressOf(p.n + 1, firstMissing(apiKey, form.endpoint, model), listCode.current, now));
    await trySubmit({ form: { ...form, model }, apiKey, hook, router, canStore });
  }, [apiKey, form, hook, router, canStore, models]));

  return (
    <section id="byoai" data-testid="byoai-panel">
      {/* One column vs. two is decided by **how wide this container is** (`@md`), not
          how wide the viewport is (`md:`). It used to be `md:grid-cols-[1fr_2fr]`:
          any viewport past 768 forced two columns — but this panel now also lives in
          the reader's 380px right rail, where a 1920px screen still counts as "wide",
          collapsing into two narrow columns of one or two words per line, with the
          endpoint and key inputs overflowing off-screen.
          When a component moves to a new home, its markup travels with it — the
          layout width it was designed against does not. */}
      <div className="@container">
        {/* Ten tracks with the page gutter: on the gate, where this block is columns 2–11, they
            are the page's own columns — the headline takes three, the form seven. */}
        <div className="grid grid-cols-1 @md:grid-cols-10 gap-x-(--grid-gutter) gap-y-12 [&>*]:min-w-0 [&>*:first-child]:@md:col-span-3 [&>*:last-child]:@md:col-span-7">
          <BYOAIHeadline />
          <BYOAIForm
            form={form} onProvider={onProvider}
            onEndpoint={onEndpoint} onModel={onModel}
            apiKey={apiKey} setApiKey={setApiKey} onKeyBlur={onKeyBlur} handle={handle}
            keyId={load.keyId} onLoad={load.onLoad}
            onSubmit={onSubmit} busy={hook.byoai.busy} error={hook.byoai.error} tried={tried} mark={mark}
            hint={hintOf(press, mark)}
            models={models} modelError={modelError} canStore={canStore}
            endpointId={endpointId} modelId={modelId}
          />
        </div>
      </div>
    </section>
  );
}

function BYOAIHeadline() {
  const t = useTranslations('gate');
  return (
    <div>
      <div className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-3 flex items-baseline gap-2">
        <span>{t('common.noCode')}</span>
        <span className="text-(--color-faint)">·</span>
        <span className="text-(--color-muted)">{t('byoai.kicker')}</span>
      </div>
      <h2 className="font-serif text-(--color-ink) text-title font-normal tracking-[-0.015em]">
        {t('byoai.headline')}<span className="text-(--color-ink)">.</span>
      </h2>
      <p className="font-serif text-body text-(--color-ink) mt-3" data-testid="byoai-for-who">
        {t('byoai.forWho')}
      </p>
      <p className="font-serif text-body text-(--color-muted) mt-2">
        {t('byoai.lede')}
      </p>
      {/* "stays in this browser · stored encrypted" is said once, at the key field (BYOAIKeyRow). */}
      <ul className="mt-5 mono text-meta tracking-[0.06em] text-(--color-muted)">
        <li><span className="text-(--color-faint)">·</span> {t('byoai.bulletPays')}</li>
        <li><span className="text-(--color-faint)">·</span> {t('byoai.bulletPrivate')}</li>
      </ul>
    </div>
  );
}

type FormProps = {
  form: ProviderFormState;
  onProvider: (p: string) => void;
  onEndpoint: (v: string) => void;
  onModel: (v: string) => void;
  apiKey: string;
  setApiKey: (v: string) => void;
  onKeyBlur: () => void;
  // keyId / onLoad —— the key field's id, and LOAD MODELS: loads, or with no key says why and
  // focuses the key field.
  keyId: string;
  onLoad: () => void;
  handle: string;
  onSubmit: (e: React.FormEvent) => void;
  busy: boolean;
  error: string | null;
  tried: boolean;
  // mark —— the field a press blamed, while still missing: it is invalid, described by the status line.
  mark: Need;
  hint: HintKey;
  models: ModelListHook;
  // modelError — the `LOAD MODELS` rejection, pinned under that button instead
  // of the viewport corner (UX-82).
  modelError: string | null;
  // canStore — whether this browser can store a key (F-D-14). If it can't, the
  // whole BYOAI path is a dead end.
  canStore: boolean;
  endpointId: string;
  modelId: string;
};

function BYOAIForm(p: FormProps) {
  const t = useTranslations('gate.byoai');
  const ph = placeholdersFor(p.form.provider, t('keyPlaceholder'));
  const message = useNewest(p.modelError, p.error);
  const statusId = `${p.keyId}-status`;
  return (
    // autoComplete off on the form + new-password on the key (below) stop the browser's
    // login-form heuristic autofilling a saved email→model / password→key (UX-8).
    <form onSubmit={p.onSubmit} className="rise" autoComplete="off">
      {/* These four fields **must stack in a single column**. A 2x2 layout was tried
          to shrink this section's vertical footprint (UX-37: this is a fallback path
          only visitors without a code take, yet it's the tallest block on the page) —
          at a 1280 viewport this column is only ~350px wide, so splitting it in half
          truncates the endpoint and crushes `LOAD MODELS` into API KEY. Actually
          lowering its footprint needs collapsing or restructuring the page, both of
          which change interaction and tests and are out of scope for the design lane. */}
      <InsecureOriginNote canStore={p.canStore} handle={p.handle} />
      <ProviderRow value={p.form.provider} onChange={p.onProvider} />
      <KeyRow
        id={p.keyId}
        value={p.apiKey} onChange={p.setApiKey} onBlur={p.onKeyBlur}
        placeholder={ph.key}
        keyPrefix={ph.keyPrefix}
        invalid={p.mark === 'key'} statusId={statusId}
      />
      <div className="mt-5">
        {/* LOAD MODELS is never greyed for an empty key: a press says why in the slot beside the
            submit (ReadyRow) and moves focus to the key field (onLoad in BYOAIPanel). */}
        <BYOAIAdvanced
          endpoint={p.form.endpoint} onEndpoint={p.onEndpoint} endpointPlaceholder={ph.endpoint}
          endpointId={p.endpointId} endpointAria={invalidAria(p.mark === 'endpoint', statusId)}
          model={p.form.model} onModel={p.onModel}
          models={p.models}
          loadDisabled={false}
          onLoad={p.onLoad}
          modelId={p.modelId} modelAria={invalidAria(p.mark === 'model', statusId)}
        />
      </div>
      {/* Both rejections (LOAD MODELS, UX-82; the submit, F-G-6) land in the one reserved slot
          beside the submit, outside the fold, where the visitor's eyes are. The newer replaces
          the older, so the fields sit close to the submit and nothing moves. */}
      <ReadyRow
        apiKey={p.apiKey} endpoint={p.form.endpoint} model={p.form.model}
        busy={p.busy} canStore={p.canStore} tried={p.tried} message={message} statusId={statusId}
        hint={p.hint} live={p.mark === ''}
      />
    </form>
  );
}

// InsecureOriginNote — this page was opened over http from another machine, so this
// browser **has no** `crypto.subtle`, and the key has nowhere to be stored (F-D-14).
// It is the panel's first line, before any field: when a path is a dead end, the visitor
// shouldn't fill out the whole form only to hit "try again" — retrying can never succeed.
// It states the way out (ask the owner for an https address), not a transient state.
function InsecureOriginNote({ canStore, handle }: { canStore: boolean; handle: string }) {
  const t = useTranslations('gate.byoai');
  return canStore ? null : (
    <div className="mb-6">
      <p className="mono text-meta tracking-[0.06em] text-(--color-accent)" data-testid="byoai-insecure-origin">
        {t('insecureOrigin', { handle })}
      </p>
    </div>
  );
}


// useNewest —— the model-list rejection and the submit rejection share one slot. Whichever arrived
// last shows; it leaves when its own message clears.
function useNewest(model: string | null, submit: string | null): SlotMsg {
  const [newest, setNewest] = useState<SlotMsg>(null);
  useEffect(() => setNewest((cur) => slotMsg(model, 'byoai-model-error', cur)), [model]);
  useEffect(() => setNewest((cur) => slotMsg(submit, 'byoai-error', cur)), [submit]);
  return newest;
}

function slotMsg(text: string | null, testid: string, cur: SlotMsg): SlotMsg {
  return text !== null ? { text, testid } : dropOwn(cur, testid);
}

function dropOwn(cur: SlotMsg, testid: string): SlotMsg {
  return cur?.testid === testid ? null : cur;
}

interface Placeholders {
  endpoint: string;
  key: string;
  // keyPrefix — passed through as-is for the shape hint (the `…` version in the
  // placeholder reads as an example, not a validation rule).
  keyPrefix: string;
}

const EMPTY_PRESET: InferencePreset = {
  name: '', label: '', baseUrl: '', keyPrefix: '',
};

// pasteKey —— the key field's words when the provider has no known key prefix (i18n).
function placeholdersFor(provider: string, pasteKey: string): Placeholders {
  const preset = lookupPreset(provider) ?? EMPTY_PRESET;
  return {
    endpoint: epPlaceholder(preset.baseUrl),
    key: keyPlaceholder(preset.keyPrefix, pasteKey),
    keyPrefix: preset.keyPrefix,
  };
}

function epPlaceholder(baseUrl: string): string {
  return baseUrl === '' ? 'https://your-endpoint.example.com' : baseUrl;
}

function keyPlaceholder(keyPrefix: string, pasteKey: string): string {
  return keyPrefix === '' ? pasteKey : `${keyPrefix}…`;
}

function ProviderRow({ value, onChange }: { value: string; onChange: (p: string) => void }) {
  const t = useTranslations('gate.byoai');
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="block mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-2">
        {t('chooseModel')}
      </label>
      {/* This used to be `provider-pick is-on` — a near-black solid fill, the heaviest
          block of color on the whole gate page (UX-36). A "pick a provider" dropdown
          shouldn't outweigh the "get in" action. Switched to the app-wide dropdown. */}
      <SelectField
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        testid="byoai-provider"
        className="mb-5"
        mono
      >
        {PRESETS.map((p) => (
          <option key={p.name} value={p.name}>{p.label}</option>
        ))}
      </SelectField>
    </>
  );
}

// firstOf / firstModel — the first model of a loaded list, taken only while none is set.
function firstOf(options: readonly string[] | null): string {
  return (options ?? [''])[0] ?? '';
}

function firstModel(p: ProviderFormState, first: string): ProviderFormState {
  return p.model === '' ? setModel(p, first) : p;
}

// useLoadOrPoint — LOAD MODELS stays enabled. With a key it loads; with none it blames the key
// (blameKey: the slot beside the submit says "key first", the key field is marked and takes focus).
function useLoadOrPoint(
  models: ModelListHook,
  input: { provider: string; endpoint: string; key: string },
  setError: (m: string | null) => void,
  blameKey: () => void,
) {
  const keyId = useId();
  const onLoad = useCallback(() => {
    setError(null);
    input.key.trim() === '' ? blameKey() : void models.load(input);
  }, [models, input, setError, blameKey]);
  return { keyId, onLoad };
}

// autoLoad — once a key is in (on leaving the key field), ask the provider for its models,
// unless a list is already loaded or the key is too short to be one.
function autoLoad(models: ModelListHook, input: { provider: string; endpoint: string; key: string }): void {
  const ready = models.state.options === null && input.key.trim().length > 12;
  ready && void models.load(input);
}

// modelOrFirst —— the model to send: the one set, or with a key and an endpoint in and no list yet,
// the first of the provider's list fetched in this press (a visitor who pastes a key and presses
// Enter still starts). Without an endpoint there is no list to ask; the press blames the endpoint.
async function modelOrFirst(
  model: string, models: ModelListHook, input: { provider: string; endpoint: string; key: string },
): Promise<string> {
  return needsList(model, input, models) ? firstOf(await models.load(input)) : model;
}

function needsList(model: string, input: { endpoint: string; key: string }, models: ModelListHook): boolean {
  return firstMissing(input.key, input.endpoint, model) === 'model' && models.state.options === null;
}

// trySubmit — a wrapper that only submits once the form is fully filled; kept at
// file scope so the onSubmit useCallback stays at complexity 1. Invalid input sends
// nothing — the hint beside the button says what is missing (ReadyHint).
async function trySubmit(args: {
  form: ProviderFormState;
  apiKey: string;
  hook: GateHook;
  router: ReturnType<typeof useRouter>;
  canStore: boolean;
}): Promise<void> {
  const key = args.apiKey.trim();
  const endpoint = args.form.endpoint.trim();
  const model = args.form.model.trim();
  const ready = isValid(key, endpoint, model) && args.canStore;
  ready && (await runBYOAISubmit(
    { provider: args.form.provider, endpoint, model, key },
    args.hook, args.router,
  ));
}

async function runBYOAISubmit(
  input: { provider: string; endpoint: string; model: string; key: string },
  hook: GateHook,
  router: ReturnType<typeof useRouter>,
): Promise<void> {
  const ok = await hook.submitBYOAI(input);
  // Lands on / — byoai state lives in localStorage (use-gate.persistSession),
  // read by the store on page-shell mount; the URL carries no flag. Carries the
  // homepage question through as ?q= (same as the code path).
  ok && router.push(postGateHref());
}
