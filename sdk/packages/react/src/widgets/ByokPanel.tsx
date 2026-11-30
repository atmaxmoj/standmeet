// ByokPanel —— the visitor brings their own AI key, inside the AgentWidget. Shown when the owner's
// public quota can't serve (spent, or the provider is rate-limiting). The key is stored encrypted in
// this browser only (sdk-core byoai.ts), sent only with the visitor's own questions, and a byoai
// session reads only what the owner published. Same preset list, labels and model behaviour as the
// /gate panel (app BYOAIPanel + BYOAIAdvanced): the visitor picks a provider and pastes a key; the
// endpoint comes from the preset and the model from the provider's own list once the key is in.
// Both sit under one "advanced" disclosure for a self-hosted endpoint or a model of their choice.

import React, { useEffect, useId, useRef, useState } from 'react';
import { keyStorageAvailable, lookupPreset, PRESETS, type BYOAICredFull } from '@standmeet/sdk-core';
import { useT, type MessageKey } from '../i18n.js';
import { listProviderModels } from '../chat/api.js';

// spent —— why the panel is open. true = the owner's tier genuinely can't serve this turn (its free
// quota is gone / it rate-limited), so the "free quota is used up" intro is true. false = the visitor
// CHOSE to bring their own key while the tier still works, so that intro would be a lie (owner caught
// it: "但是这次是我自己点的") — show the neutral invitation instead.
// noPublic —— the owner has no public chat at all (not a spent quota): the intro says only people
// with a code can ask here, and the key is the visitor's other way in.
// startOpen —— false where the panel would cover the page (the dock, the rail, the app reader's
// fixed box): there it starts as its one-line sentence and opens when the visitor asks for it.
export function ByokPanel(
  { onUse, spent = false, noPublic = false, startOpen = true }: {
    readonly onUse: (cred: BYOAICredFull) => Promise<void>;
    readonly spent?: boolean;
    readonly noPublic?: boolean;
    readonly startOpen?: boolean;
  },
): React.ReactElement {
  const t = useT();
  const f = useByokForm();
  // tries —— how many times a press found something missing. The button is never greyed to block an
  // unfinished form; pressing it says what is still missing, in the line above it, marks the first
  // missing field invalid (described by that line) and moves focus there (MWG
  // accessible-error-announcement; the site-wiki Editor's aria-invalid pattern).
  const [tries, setTries] = useState(0);
  const tried = tries > 0;
  const statusId = useId();
  const listId = useId();
  const fields = { key: useRef<HTMLInputElement>(null), endpoint: useRef<HTMLInputElement>(null), model: useRef<HTMLInputElement>(null) };
  // After the render that set aria-invalid, so a screen reader reads the reason with the field. Only a
  // press moves focus: typing that changes `need` must not pull the caret to another field.
  const mark = blamed(f.need, f.listCode);
  // echoAt —— the press whose blamed field already had focus (Enter pressed in it): focus does not
  // move, so that press's reason goes to the live part instead and is read once.
  const [echoAt, setEchoAt] = useState(0);
  useEffect(() => {
    tries > 0 && mark !== '' && reveal(fields[mark].current) && setEchoAt(tries);
  }, [tries]);
  const invalidProps = (n: Need) => ({
    'aria-invalid': tried && mark === n,
    'aria-describedby': tried && mark === n ? statusId : undefined,
  });
  const press = useSubmit(f, onUse, () => setTries((n) => n + 1));
  // canStore —— this browser can hold a key (Web Crypto; not on plain http from another machine).
  // Asked after mount, so an https visitor sees no warning flash. When it cannot, the status line
  // says so from the start, and a press moves focus to that line instead of sending.
  const canStore = useCanStore();
  const statusRef = useRef<HTMLParagraphElement>(null);
  const onSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    canStore ? press.submit() : statusRef.current?.focus();
  };

  return (
    // A native disclosure. Where it has room (the home page's inline agent) and the visitor asked for
    // it or the owner has no public chat, it is already open; otherwise it is one line (the sentence
    // that says why) and the visitor opens the form. Styles are the .smc-byok* rules in chat.css.
    <details data-testid="agent-widget-byok" className="smc-byok" open={startOpen && (!spent || noPublic)}>
      <summary className="smc-byok-summary" data-testid="agent-widget-byok-toggle">
        <span className="smc-byok-intro smc-g-more">{t(introKey(spent, noPublic))}</span>
      </summary>
      <form className="smc-byok-form" autoComplete="off" onSubmit={onSubmit}>
        {/* Why a key, what it is for, where it stays — before the first field, so nobody types a
            key without knowing it never leaves this browser except with their own questions. */}
        <p className="smc-byok-why" data-testid="agent-widget-byok-why">
          {t('byokWhy')} {t('byokForget')}
        </p>
        <label className="smc-byok-field is-select">
          <span>{t('byokProvider')}</span>
          <select
            data-testid="agent-widget-byok-provider" value={f.provider}
            onChange={(e) => f.pick(e.target.value)} className="smc-byok-input"
          >
            {PRESETS.map((p) => <option key={p.name} value={p.name}>{p.label}</option>)}
          </select>
        </label>
        <label className="smc-byok-field">
          {/* The space keeps the two words apart in the field's name ("api key required"). */}
          <span>{t('byokKey')}{' '}<span className="smc-byok-required">{t('byokRequired')}</span></span>
          <input
            ref={fields.key} {...invalidProps('key')} aria-required="true"
            data-testid="agent-widget-byok-key" type="password" value={f.key}
            autoComplete="new-password" onChange={(e) => f.setKey(e.target.value)} onBlur={f.keyLeft}
            placeholder={keyPlaceholder(f.provider)}
            className="smc-byok-input"
          />
        </label>
        <details className="smc-byok-advanced" data-testid="agent-widget-byok-advanced">
          <summary className="smc-byok-advanced-summary">
            <span className="smc-g-more">{t('byokAdvanced')}</span>
            <span className="smc-byok-advanced-value">{f.model}</span>
          </summary>
          <div className="smc-byok-advanced-body">
            <label className="smc-byok-field">
              <span>{t('byokEndpoint')}</span>
              <input
                ref={fields.endpoint} {...invalidProps('endpoint')}
                data-testid="agent-widget-byok-endpoint" type="url" value={f.endpoint} spellCheck={false}
                onChange={(e) => f.setEndpoint(e.target.value)} placeholder={URL_HINT} className="smc-byok-input"
              />
            </label>
            <label className="smc-byok-field">
              <span>{t('byokModel')}</span>
              <input
                ref={fields.model} {...invalidProps('model')} list={listId}
                data-testid="agent-widget-byok-model" value={f.model} spellCheck={false}
                onChange={(e) => f.setModel(e.target.value)} placeholder={t('byokModelPlaceholder')} className="smc-byok-input"
              />
              <datalist id={listId}>{f.models.map((m) => <option key={m} value={m} />)}</datalist>
            </label>
          </div>
        </details>
        {/* The status line, always mounted. The missing piece moves focus into the blamed field,
            which lists this line in aria-describedby, and the insecure-origin note moves focus to the
            line itself: neither is live, so each is read once. A save failure moves no focus, so it
            sits in the always-mounted live part. */}
        <p ref={statusRef} tabIndex={-1} id={statusId} className="smc-byok-error" data-testid="agent-widget-byok-need">
          <StatusParts
            text={statusText(t, { failed: press.failed, canStore, need: tried ? f.need : '', listCode: f.listCode })}
            live={press.failed || (tried && echoAt === tries)}
          />
        </p>
        <button type="submit" data-testid="agent-widget-byok-submit" className="smc-byok-submit" aria-busy={press.busy}>
          <span className="smc-g-enter">{t('byokSubmit')}</span>
        </button>
      </form>
    </details>
  );
}

// StatusParts —— the line's text in its live part (live: a failure that moves no focus) or its plain
// part (a reason that focus reads).
function StatusParts({ text, live }: { text: string; live: boolean }): React.ReactElement {
  const [inLive, inPlain] = live ? [text, ''] : ['', text];
  return <><span role="status">{inLive}</span>{inPlain}</>;
}

// reveal —— focus a field, opening the "advanced" disclosure that holds it first (a closed
// <details> body cannot take focus). True when the field already had focus (nothing is re-read).
function reveal(el: HTMLInputElement | null): boolean {
  // The root's activeElement, so a field inside <standmeet-chat>'s shadow root is seen too.
  const had = el !== null && (el.getRootNode() as Document | ShadowRoot).activeElement === el;
  const box = el?.closest('details');
  box && (box.open = true);
  el?.focus();
  return had;
}

type ByokForm = ReturnType<typeof useByokForm>;

// useByokForm —— the four values, and the provider's model list: loaded once a key is in (on leaving
// the key field, or on submit), and its first model taken while none is set (the gate's Tesler rule).
function useByokForm() {
  const [provider, setProvider] = useState('anthropic');
  const [endpoint, setEndpoint] = useState(lookupPreset('anthropic')?.baseUrl ?? '');
  const [model, setModel] = useState('');
  const [key, setKey] = useState('');
  const [models, setModels] = useState<readonly string[]>([]);
  const [listCode, setListCode] = useState('');
  // loading —— the one request for the current provider + key; a second ask reuses it.
  const loading = useRef<Promise<string> | null>(null);
  const loadModels = (): Promise<string> => {
    loading.current = loading.current ?? listProviderModels({ provider, endpoint: endpoint.trim(), key: key.trim() })
      .then((r) => {
        const first = r.ok ? (r.models[0] ?? '') : '';
        setModels(r.ok ? r.models : []);
        setListCode(r.ok ? '' : r.code);
        setModel((m) => m || first);
        return first;
      });
    return loading.current;
  };
  const pick = (name: string): void => {
    setProvider(name);
    setEndpoint(lookupPreset(name)?.baseUrl ?? '');
    // A model id belongs to its provider: the new one's list replaces it.
    setModel('');
    setModels([]);
    setListCode('');
    loading.current = null;
  };
  const keyChanged = (v: string): void => { setKey(v); loading.current = null; };
  const keyLeft = (): void => { keyOK(key) && void loadModels(); };
  return {
    provider, endpoint, model, key, models, listCode, pick, setEndpoint, setModel,
    setKey: keyChanged, keyLeft, loadModels, need: firstMissing(key, endpoint, model),
  };
}

// useSubmit —— the press. A missing model is fetched from the provider's list first, so a visitor who
// pastes a key and presses at once still starts; only what is still missing after that is reported
// (onMissing). busy: the submit shows aria-busy and a repeat press is ignored (the ref guards two
// presses in one frame; the state draws it).
function useSubmit(f: ByokForm, onUse: (cred: BYOAICredFull) => Promise<void>, onMissing: () => void) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async (): Promise<void> => {
    const model = f.model.trim() || (keyOK(f.key) ? await f.loadModels() : '');
    const ready = firstMissing(f.key, f.endpoint, model) === '';
    setFailed(false);
    ready ? await onUse({ provider: f.provider, endpoint: f.endpoint.trim(), model, key: f.key.trim() }) : onMissing();
  };
  const submit = (): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    run()
      .catch(() => { setFailed(true); })
      .finally(() => { inFlight.current = false; setBusy(false); });
  };
  return { submit, busy, failed };
}

// statusText —— the save failure wins; then a browser that cannot store a key; then the missing
// piece: the key (the gate's fill hint), or the endpoint / model under "advanced" — for a missing
// model, why the provider's list did not load, worded here from its error code (never the server's
// English sentence). '' when there is nothing to say.
const NEED_KEY: Record<Need, MessageKey | ''> = {
  key: 'byokNeed', endpoint: 'byokNeedAdvanced', model: 'byokNeedAdvanced', '': '',
};

function statusText(
  t: ReturnType<typeof useT>, s: { failed: boolean; canStore: boolean; need: Need; listCode: string },
): string {
  const k = statusKey(s);
  return k === '' ? '' : t(k);
}

function statusKey(s: { failed: boolean; canStore: boolean; need: Need; listCode: string }): MessageKey | '' {
  const lead: readonly [boolean, MessageKey | ''][] = [
    [s.failed, 'byokSaveFailed'],
    [!s.canStore, 'byokInsecure'],
    [s.need === 'model', modelListKey(s.listCode)],
  ];
  return lead.find(([on, k]) => on && k !== '')?.[1] ?? NEED_KEY[s.need];
}

// MODEL_LIST_KEY —— POST /inference/models error codes (backend infra/providermodels). Anthropic
// has no list (no_model_list): the visitor fills the model in by hand. Any other code, or none
// (offline), says the list did not come.
const MODEL_LIST_KEY: Partial<Record<string, MessageKey>> = {
  no_model_list: 'byokModelsFill',
  endpoint_required: 'byokModelsEndpoint',
  endpoint_blocked: 'byokModelsBlocked',
  provider_unreachable: 'byokModelsUnreachable',
  models_forbidden: 'byokModelsForbidden',
  models_rate_limited: 'byokModelsBusy',
};

function modelListKey(code: string): MessageKey | '' {
  return code === '' ? '' : MODEL_LIST_KEY[code] ?? 'byokModelsNone';
}

// useCanStore —— keyStorageAvailable() read after mount (true during SSR and the first render).
function useCanStore(): boolean {
  const [can, setCan] = useState(true);
  useEffect(() => { setCan(keyStorageAvailable()); }, []);
  return can;
}

// Need —— the first field still missing, in form order ('' = the form is ready). A key under 13
// characters counts as missing.
type Need = 'key' | 'endpoint' | 'model' | '';

// blamed —— the field a press marks invalid and focuses. The model is missing because the list did
// not load; when the provider refused the key (models_forbidden), the key is what to fix.
function blamed(need: Need, listCode: string): Need {
  return need === 'model' && listCode === 'models_forbidden' ? 'key' : need;
}

function keyOK(key: string): boolean {
  return key.trim().length > 12;
}

function firstMissing(key: string, endpoint: string, model: string): Need {
  const checks: readonly [Need, boolean][] = [
    ['key', keyOK(key)], ['endpoint', endpoint.trim() !== ''], ['model', model.trim() !== ''],
  ];
  return checks.find(([, ok]) => !ok)?.[0] ?? '';
}

// keyPlaceholder —— the provider's key shape ("sk-ant-…"), or nothing when it has none.
function keyPlaceholder(provider: string): string {
  const prefix = lookupPreset(provider)?.keyPrefix ?? '';
  return prefix === '' ? '' : `${prefix}…`;
}

// A URL shape, not a word.
const URL_HINT = 'https://…';

const INTRO = { true: 'byokIntro', false: 'byokIntroOptional' } as const;

function introKey(spent: boolean, noPublic: boolean): 'byokIntro' | 'byokIntroOptional' | 'byokIntroNoPublic' {
  return noPublic ? 'byokIntroNoPublic' : INTRO[`${spent}`];
}
