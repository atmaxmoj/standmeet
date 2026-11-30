// SupplierSpecIngest —— #155 area A: spec ingestion. owner pastes / uploads / URL-fetches an
// OpenAPI spec -> backend validates it (same 3.0 parser, normalized) -> shows a supplier
// candidate (seam title) or a human-readable rejection reason.
// First step of spec-driven assembly: feed in a spec from any author's hand.

'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  useSupplierIngest, type AuthForms, type AuthScheme,
} from '@/lib/admin/use-supplier-ingest';
import {
  isAssemblable, type AssembleFn, type AssembleInput, type AssembleState,
} from '@/lib/admin/use-supplier-upload';
import { usePending } from '@/lib/ui/use-pending';
import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { FilePicker } from '@/components/admin/atoms/FilePicker';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { SupplierCredForm } from '@/components/admin/SupplierCredForm';
import { SupplierCard } from '@/components/admin/sections/suppliers/SupplierCard';

// SupplierSpecIngest —— **there is exactly one form for adding a supplier** (F-C-21). There
// used to be a second, differently-shaped `{spec, binding}` textarea under the seam card;
// navigating to it wiped out whatever was filled in here. Now AssembleView renders this same
// component. "Only one form" means one **implementation**, not one location — the same
// component appearing in two places isn't drift; two different implementations would be.
//
// onAssemble —— assembly (create the supplier + store credentials). Only clickable once
// validation passes and a candidate exists: this form **collects everything assembly needs**
// (spec, optional binding, base URL, auth scheme, credentials) — it was previously missing an
// exit for all of it.
// onCandidate —— notifies the parent when validation yields a candidate (the owner has picked
// the "bring your own spec" path). The protocol form under the seam card collapses in
// response: the two forms' field testids share the same namespace, and having both on screen at
// once would eventually collide (see AssembleView).
export function SupplierSpecIngest({ onAssemble, onCandidate, assemble }: {
  onAssemble?: AssembleFn;
  onCandidate?: (has: boolean) => void;
  assemble?: AssembleState;
}) {
  const state = assemble ?? NO_ASSEMBLE;
  return state.id === null
    ? (
      <IngestForm
        onAssemble={onAssemble} onCandidate={onCandidate} assembleError={state.error}
      />
    )
    : <AssembledCard id={state.id} />;
}

// NO_ASSEMBLE —— the empty state when no assemble is passed (the plain-ingest / plain-cred-form
// call paths never need assembly). A constant instead of inline optional chaining: each `?.` in
// that chain counts as a branch and would trip the complexity gate.
const NO_ASSEMBLE: AssembleState = { id: null, error: '' };

// AssembledCard —— once assembly finishes, **the form yields to this card**. The card is the
// sole home for credentials + Connect; leaving the ingest form on screen would let its derived
// supplier-connect-button (the one `ConnectMaybe` renders with no onClick) coexist with the
// card's real, working one — a dead button sitting next to a live one.
function AssembledCard({ id }: { id: string }) {
  return <SupplierCard entry={{ id, seam: '', kind: 'openapi' }} />;
}

function IngestForm({ onAssemble, onCandidate, assembleError }: {
  onAssemble?: AssembleFn;
  onCandidate?: (has: boolean) => void;
  assembleError: string;
}) {
  const hook = useSupplierIngest();
  const bindingRef = useRef('');
  const schemeRef = useRef('');
  const credsRef = useRef<Record<string, string>>({});
  // scopesRef —— the oauth2 scopes checked. Stored into the new supplier alongside the
  // credentials; missing it means the authorization redirect requests fewer scopes than
  // intended, while the UI looks entirely normal (checkboxes checked, appears to have taken).
  const scopesRef = useRef<Set<string>>(new Set());
  const [expose, setExpose] = useState(false);
  const [useless, setUseless] = useState(false);
  const hasCandidate = hook.candidate !== null;
  const spec = useSpecGate(hook);
  useEffect(() => { onCandidate?.(hasCandidate); }, [hasCandidate, onCandidate]);
  // buildInput —— packages everything collected on the form into one assembly call's input.
  // authScheme: if the dropdown was never touched, use the first scheme from the derived form.
  // Leaving it blank means the backend can't pick a unique one among three manual candidates —
  // the supplier gets created but the credential form fails to derive.
  const buildInput = (): AssembleInput => ({
    spec: hook.specText(), url: hook.sourceUrl(),
    binding: bindingRef.current, baseUrl: hook.baseUrl(),
    authScheme: schemeRef.current === '' ? defaultScheme(hook.auth) : schemeRef.current,
    exposeAsAgentTools: expose,
    credentials: credsRef.current,
    scopes: [...scopesRef.current],
  });
  // assemble —— what gets assembled must be **usable by someone** (the rule lives in
  // isAssemblable, which is assembly semantics, not this layer). If it isn't usable, reject on
  // the spot and say what's missing, rather than creating a dead object nobody can call.
  // It returns the assembly's promise, so ASSEMBLE stays busy until it settles.
  const assemble = () => {
    const input = buildInput();
    setUseless(!isAssemblable(input));
    return isAssemblable(input) ? onAssemble?.(input) : undefined;
  };
  return (
    <div className="mb-6 border-b border-(--color-rule)/60 pb-6">
      <SpecHeading />
      <SpecTextarea onText={hook.setText} onBlur={() => { void hook.submitSpec(); }} error={hook.error} />
      <SpecReason id={spec.reasonId} missing={spec.missing} />
      <BindingTextarea onText={(t) => { bindingRef.current = t; setUseless(false); }} />
      <BaseUrlRow onText={hook.setBaseUrl} />
      <div className="flex flex-wrap gap-2 mt-2 items-center">
        <SubmitButton onClick={spec.press} />
        <FileInput onFile={hook.ingestFile} />
      </div>
      <SpecUrlRow onFetch={hook.fetchUrl} />
      <SpecError message={hook.error} />
      <SpecCandidateMaybe candidate={hook.candidate} />
      <CredFormMaybe
        auth={hook.auth}
        onScheme={(s) => { schemeRef.current = s; }}
        values={credsRef.current}
        scopes={scopesRef.current}
      />
      <ExposeRow
        show={hasCandidate}
        checked={expose}
        onChange={(v) => { setExpose(v); setUseless(false); }}
      />
      <AssembleStatus useless={useless} failure={assembleError} />
      <AssembleRow show={hasCandidate && onAssemble !== undefined} onClick={assemble} />
    </div>
  );
}

// ExposeRow —— "expose this spec's operations to the visitor AI". **Off by default, the owner
// must check it explicitly** (design source §3: this path is opt-in). It turns every operation
// in the vendor's docs into a tool the visitor AI can call — Cal.com v2 alone has 211 — so this
// is a real grant of external access and must not be inferred from whether binding is empty.
function ExposeRow({ show, checked, onChange }: {
  show: boolean;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const t = useTranslations('adminShell.specIngest');
  return show ? (
    <label className="sm-hit mt-4 flex items-center gap-2 cursor-pointer">
      <input
        type="checkbox"
        data-testid="supplier-expose-agent-tools"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="font-serif text-small text-(--color-muted)">{t('exposeLabel')}</span>
    </label>
  ) : null;
}

// AssembleStatus —— one reserved line above ASSEMBLE for its two rejections, so the button never
// moves. `useless`: no binding and expose unchecked — it names **what's missing**, not "operation
// failed". `failure`: the backend rejected assembly, **shown inside the modal** (a page toast sits
// under the modal: "I clicked assemble and nothing happened", F-C-26). The newer message wins and
// leaves when its own source clears. The status region stays mounted; only its text changes.
function AssembleStatus({ useless, failure }: { useless: boolean; failure: string }) {
  const t = useTranslations('adminShell.specIngest');
  const msg = useNewest(useless ? t('needsBindingOrExpose') : '', failure);
  return (
    <p role="status" className="sm-status-line mt-3 mb-0 mono text-meta">
      {msg === null ? null : <span data-testid={msg.testid} className="block text-(--color-accent)">{msg.text}</span>}
    </p>
  );
}

// SlotMsg / useNewest —— the RequestPanel pattern: whichever message arrived last shows. '' = none.
type SlotMsg = { text: string; testid: string } | null;

function useNewest(useless: string, failure: string): SlotMsg {
  const [newest, setNewest] = useState<SlotMsg>(null);
  useEffect(() => setNewest((cur) => slotMsg(useless, 'supplier-assemble-useless', cur)), [useless]);
  useEffect(() => setNewest((cur) => slotMsg(failure, 'supplier-assemble-error', cur)), [failure]);
  return newest;
}

function slotMsg(text: string, testid: string, cur: SlotMsg): SlotMsg {
  return text !== '' ? { text, testid } : dropOwn(cur, testid);
}

function dropOwn(cur: SlotMsg, testid: string): SlotMsg {
  return cur?.testid === testid ? null : cur;
}

// authForms —— the derived list of schemes (empty if none). Split out only to flatten the
// optional-chain branch count: `auth?.forms?.[0]?.scheme ?? ''` has four branches in one line,
// which trips the complexity gate.
function authForms(auth: AuthForms | null): AuthScheme[] {
  return auth === null ? [] : (auth.forms ?? []);
}

// defaultScheme —— the first scheme in the derived form (the effective value when the owner
// hasn't actively chosen one, kept consistent with SchemePicker's default selection). No scheme
// derived at all -> empty string (the case where the spec itself declares a single scheme).
function defaultScheme(auth: AuthForms | null): string {
  return authForms(auth)[0]?.scheme ?? '';
}

// AssembleRow —— the assembly action. **Only appears once there's a candidate**: showing a
// clickable button before the spec has passed validation would make "click and nothing happens"
// the product's behavior.
// Busy while the create runs: aria-busy + sm-pending, and a second press is ignored, so a double
// press never creates two services.
function AssembleRow({ show, onClick }: { show: boolean; onClick: () => unknown }) {
  const t = useTranslations('adminShell.specIngest');
  const pending = usePending();
  return show ? (
    <div className="mt-4">
      <button
        type="button" {...pending.props(onClick)}
        data-testid="supplier-assemble-button"
        className="sm-btn sm-btn-solid sm-btn-sm sm-pending"
      >
        {t('assemble')}
      </button>
    </div>
  ) : null;
}

// BaseUrlRow —— the base URL the owner fills in by hand when the spec doesn't declare `servers`
// (F-C-22). **Always present**, not something that only appears after an error: an input that
// only shows up after failure still leaves the owner with nowhere to type on the first read of
// that rejection.
function BaseUrlRow({ onText }: { onText: (t: string) => void }) {
  const t = useTranslations('adminShell.specIngest');
  return (
    <label className="block mt-4">
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint) block mb-1">
        {t('baseUrlLabel')}
      </span>
      <input
        type="text"
        data-testid="supplier-spec-base-url"
        onChange={(e) => onText(e.target.value)}
        placeholder="https://api.example.com/v2"
        className="sm-field-input sm-mono"
      />
    </label>
  );
}

// BindingTextarea —— this field used to have **only a placeholder, no label** (UX-81): in the
// same modal, the field above had `PASTE AN OPENAPI SPEC` + an explanatory line, the field
// below had `BASE URL —— ONLY IF…`, and this one alone had neither. And the placeholder text
// "maps operations to a seam contract" was this field's **only** explanation — it vanished
// the moment the owner started typing, the classic placeholder-as-label problem.
// The label and explanation are now permanent; the placeholder is back to being just an example.
// The explanation sits outside the <label> (inside it, it joined the field's accessible name); the
// field points at it with aria-describedby (MWG forms).
function BindingTextarea({ onText }: { onText: (t: string) => void }) {
  const t = useTranslations('adminShell.specIngest');
  const hintId = useId();
  return (
    <div className="mt-4">
      <label className="block">
        <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint) block mb-1">
          {t('bindingLabel')}
        </span>
        <textarea
          data-testid="supplier-binding-input"
          onChange={(e) => onText(e.target.value)}
          placeholder={'book:\n  operation: createBooking'}
          rows={4}
          aria-describedby={hintId}
          className="w-full bg-transparent border border-(--color-muted) focus:border-(--color-ink) rounded-sm p-2 mono text-meta"
        />
      </label>
      <p id={hintId} className="sm-field-hint">
        {t('bindingHint')}
      </p>
    </div>
  );
}

function SpecCandidateMaybe({ candidate }: { candidate: { title: string } | null }) {
  return candidate === null ? null : <SpecCandidate title={candidate.title} />;
}

function CredFormMaybe({ auth, onScheme, values, scopes }: {
  auth: AuthForms | null;
  onScheme: (s: string) => void;
  values: Record<string, string>;
  scopes: Set<string>;
}) {
  return auth === null
    ? null
    : <SupplierCredForm auth={auth} onScheme={onScheme} values={values} scopes={scopes} />;
}

function SpecHeading() {
  const t = useTranslations('adminShell.specIngest');
  return (
    <div className="mb-2">
      <div id="supplier-spec-heading" className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {t('heading')}
      </div>
      <p id="supplier-spec-blurb" className="font-serif text-small text-(--color-muted) mt-1">
        {t('blurb')}
      </p>
    </div>
  );
}

// SpecTextarea —— named by the heading above it, described by its blurb; while a spec error shows
// (it can appear on blur), the field is aria-invalid and lists the error line too.
function SpecTextarea({ onText, onBlur, error }: { onText: (t: string) => void; onBlur: () => void; error: string }) {
  const failed = error !== '';
  return (
    <textarea
      data-testid="supplier-spec-input"
      aria-labelledby="supplier-spec-heading"
      aria-describedby={failed ? `supplier-spec-blurb ${SPEC_ERROR_ID}` : 'supplier-spec-blurb'}
      aria-invalid={failed}
      spellCheck={false}
      onChange={(e) => onText(e.target.value)}
      onBlur={onBlur}
      placeholder='{ "openapi": "3.0.0", "info": { … }, "servers": [ … ], "paths": { … } }'
      rows={6}
      className="w-full bg-transparent border border-(--color-muted) focus:border-(--color-ink) rounded-sm p-2 mono text-meta"
    />
  );
}

// useSpecGate —— USE THIS SPEC with nothing pasted sends nothing: it says why under the field,
// marks the field invalid and moves focus into it (R12 submit rule). Leaving the field empty (blur)
// stays quiet; only the press asks for a spec.
function useSpecGate(hook: ReturnType<typeof useSupplierIngest>) {
  const reasonId = useId();
  const { missing, gate } = useRequiredGate(reasonId);
  const press = () => gate(
    [{ key: 'specRequired', testid: 'supplier-spec-input', value: hook.specText() }],
    hook.submitSpec,
  );
  return { reasonId, missing, press };
}

function SpecReason({ id, missing }: { id: string; missing: Required | null }) {
  const t = useTranslations('adminShell.specIngest');
  return <FieldReason id={id} text={missing === null ? null : t(missing.key)} />;
}

function SubmitButton({ onClick }: { onClick: () => unknown }) {
  const t = useTranslations('adminShell.specIngest');
  const pending = usePending();
  return (
    <button
      type="button" {...pending.props(onClick)}
      data-testid="supplier-spec-submit"
      className="sm-btn sm-btn-solid sm-btn-sm sm-pending"
    >
      {t('useThisSpec')}
    </button>
  );
}

// FileInput —— uploads a spec file. UX-81 caught the browser's native `Choose File / No file
// chosen` here; now it goes through the FilePicker atom (the same fix stands in two other
// places too — see the atom's docs).
function FileInput({ onFile }: { onFile: (f: File) => void }) {
  const t = useTranslations('adminShell.specIngest');
  return (
    <FilePicker
      label={t('uploadSpec')}
      testid="supplier-spec-file"
      accept=".json,.yaml,.yml,application/json,text/yaml"
      onPick={(files) => { const f = files?.[0]; f && onFile(f); }}
    />
  );
}

function SpecUrlRow({ onFetch }: { onFetch: (url: string) => Promise<void> }) {
  const t = useTranslations('adminShell.specIngest');
  const [url, setUrl] = useState('');
  const pending = usePending();
  return (
    <div className="flex gap-2 mt-3 items-end">
      <label className="block flex-1">
        <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint) block mb-1">
          {t('orFetchFromUrl')}
        </span>
        <input
          type="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          data-testid="supplier-spec-url-input"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://api.example.com/openapi.json"
          className="sm-field-input sm-mono"
        />
      </label>
      {/* FETCH and USE THIS SPEC are **two parallel paths** for submitting a spec; one used to
          be a dark solid button and the other a light text link tucked at the right — a whole
          weight class apart (UX-81). Both mean "submit what's in this field", so they get the
          same outline button; primary/secondary weight is reserved for the real primary action
          below them (ASSEMBLE). */}
      <button
        type="button" {...pending.props(() => onFetch(url))}
        data-testid="supplier-spec-fetch-button"
        className="sm-btn sm-btn-outline sm-btn-sm sm-pending"
      >
        {t('fetch')}
      </button>
    </div>
  );
}

const SPEC_ERROR_ID = 'supplier-spec-error-line';

function SpecError({ message }: { message: string }) {
  return (
    // sm-status-line: its line (and the gap above it) is reserved, so the controls after it never move.
    <p id={SPEC_ERROR_ID} role="status" className="sm-status-line mt-3 mb-0 mono text-meta">
      {message === '' ? null : (
        <span data-testid="supplier-spec-error" className="block text-(--color-accent)">
          {message}
        </span>
      )}
    </p>
  );
}

function SpecCandidate({ title }: { title: string }) {
  const t = useTranslations('adminShell.specIngest');
  return (
    <div
      data-testid="supplier-candidate"
      className="mt-3 border border-(--color-rule) rounded-sm p-3 bg-(--color-surface)"
    >
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {t('candidate')}
      </div>
      <div className="text-small mt-1">{title}</div>
    </div>
  );
}
