// SupplierCard — one supplier card (built-in or uploaded): derived credentials form
// (supplier-field-{key}) + oauth2's redirect-uri (read-only) / scope checklist +
// Connect/Disconnect + status/error. Unification: one card for any kind/auth. Logic lives
// in use-supplier-card; this file only renders + wires up (eslint: no if, complexity <=3).

'use client';

import { useTranslations } from 'next-intl';
import { useId, useRef, useState, type ReactNode } from 'react';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { SupplierOps } from '@/components/admin/sections/suppliers/SupplierOps';
import { SecretInput } from '@/components/atoms/SecretInput';
import { SelectField } from '@/components/atoms/SelectField';
import { useSupplierRedirectURI } from '@/lib/admin/redirect-uri';
import { useSupplierCard, type SupplierCardHook, type SupplierErrorKey } from '@/lib/admin/use-supplier-card';
import type { CatalogEntry } from '@/lib/admin/use-supplier-catalog';
import { credFieldLabel } from '@/lib/admin/cred-field-label';
import { useRevealCard } from '@/lib/admin/use-reveal-card';
import { idInputFor } from '@/lib/ui/identifier-input';
import { usePending } from '@/lib/ui/use-pending';

// collapsed —— on the suppliers page every card starts closed: its name, what it adds and its
// state show, and "connect ›" opens the form. Alone (the modal after an upload) it starts open.
// reveal —— this card was picked in "+ add a service": scroll to it, open its form, focus a field.
export function SupplierCard({ entry, collapsed, reveal }: { entry: CatalogEntry; collapsed?: boolean; reveal?: boolean }) {
  return (
    <li
      data-testid={`supplier-row-${entry.id}`}
      className="sg-panel sg-rule list-none"
    >
      <SupplierCardBody entry={entry} collapsed={collapsed} reveal={reveal} />
    </li>
  );
}

// SupplierCardBody — a card's body: status + derived credentials form + Connect/Disconnect.
//
// **Built-in and owner-uploaded suppliers share this same body** (F-C-47). The uploaded
// family used to render only "seam / origin / kind / status / delete" — so the product
// let an owner create a supplier **with no way to connect it**, while that section's own
// intro read "upload your own (OpenAPI / protocol) supplier". The ability was never
// missing: `/{id}/credential-form`, `/{id}/credentials`, `/{id}/connect` all exist for any
// id, and the form is already **derived by the backend from the supplier's own declaration**
// — so there's no second UI written here for caldav or any other kind, this just wires the
// same body to the other family of rows.
export function SupplierCardBody({ entry, collapsed, reveal }: { entry: CatalogEntry; collapsed?: boolean; reveal?: boolean }) {
  const hook = useSupplierCard(entry.id);
  const name = useCardName(entry);
  const form = useRef<HTMLDetailsElement>(null);
  useRevealCard(form, reveal === true, hook.ready);
  return (
    <>
      <CardHead name={name} connected={hook.connected} connecting={hook.connecting} />
      {/* What connecting adds, then the state with why — before any field (R4). */}
      <WhatItDoes entry={entry} />
      <StateWhy connected={hook.connected} connecting={hook.connecting} stored={hook.hasCredentials} />
      <ScopeShortfallNote missing={hook.missingScopes} />
      <UnreadableNote unreadable={hook.unreadable} />
      {/* The form is disclosed per card: six open forms at once was a wall to pick from (Hick). */}
      {/* A failure (a refused connect, a failed sign-in round trip) opens it: the reason is
          inside, and a closed card would say only "not connected". */}
      <details ref={form} className="sg-panel" open={formOpen(collapsed, hook.error)}>
        <ConnectSummary connected={hook.connected} />
        <div className="sg-detail-body">
          <HelpNote help={entry.help ?? ''} />
          <SchemeSelect schemes={hook.schemes} />
          <Fields hook={hook} />
          <RedirectUri id={entry.id} authType={hook.authType} />
          <Scopes hook={hook} />
          <Actions hook={hook} name={name} />
          <ErrorLine error={hook.error} detail={hook.errorDetail} />
          <SupplierOps ops={entry.owner_ops ?? []} onRan={hook.reloadStatus} />
        </div>
      </details>
    </>
  );
}

function formOpen(collapsed: boolean | undefined, error: unknown): boolean {
  return collapsed !== true || Boolean(error);
}

// ConnectSummary —— the card's one toggle: "connect" until it is connected, then "change".
function ConnectSummary({ connected }: { connected: boolean }) {
  const t = useTranslations('adminIntegrations.supplierCard');
  return (
    <summary
      data-testid="supplier-connect-toggle"
      className="sm-hit inline-flex items-center gap-2 cursor-pointer list-none mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
    >
      <span className="sm-g-more">{t(connected ? 'toggleChange' : 'toggleConnect')}</span>
    </summary>
  );
}

// useCardName —— a plain name for a built-in whose own title is a protocol word ("Bearer API",
// "SMTP"); every other card keeps the name cardName gives it.
export function useCardName(entry: CatalogEntry): string {
  const t = useTranslations('adminIntegrations.supplierName');
  return t.has(entry.id) ? t(entry.id) : cardName(entry);
}

// WhatItDoes — what connecting this lets the AI do for visitors, by the seam it fills (the provider
// name says which service; the seam says what for). A supplier with no seam exposes its own actions.
const DOES: Record<string, string> = {
  calendar: 'calendar', mail: 'mail', im: 'im', notify: 'im', telegram: 'im', discord: 'im', smtp: 'mail',
};

// doesKey —— the "what connecting adds" key; the "+ add a service" tile says the same line.
export function doesKey(entry: CatalogEntry): string {
  return DOES[entry.seam] ?? DOES[entry.id] ?? 'other';
}

function WhatItDoes({ entry }: { entry: CatalogEntry }) {
  const t = useTranslations('adminIntegrations.design.mail.does');
  return <p className="sg-7 font-serif text-body text-(--color-ink)">{t(doesKey(entry))}</p>;
}

// StateWhy — the connection state's reason in one line: connected and in use / waiting on the other
// side / details saved, press connect / nothing filled in yet. The one control is Connect below.
type Why = 'connected' | 'connecting' | 'stored' | 'empty';
const WHY_TONE: Record<Why, string> = {
  connected: 'text-(--color-acid)',
  connecting: 'text-(--color-muted)',
  stored: 'text-(--color-ink)',
  empty: 'text-(--color-muted)',
};

function whyOf(connected: boolean, connecting: boolean, stored: boolean): Why {
  const order: readonly [boolean, Why][] = [[connecting, 'connecting'], [connected, 'connected'], [stored, 'stored']];
  return order.find(([on]) => on)?.[1] ?? 'empty';
}

function StateWhy({ connected, connecting, stored }: { connected: boolean; connecting: boolean; stored: boolean }) {
  const t = useTranslations('adminIntegrations.design.mail.why');
  const why = whyOf(connected, connecting, stored);
  return <p className={`sg-7 mono text-meta ${WHY_TONE[why]}`} data-why={why}>{t(why)}</p>;
}

// cardName — what this card is called.
//
// It always rendered `seam`, and **an uploaded supplier with no seam contract has
// an empty seam string** — a vendor like GitHub, which doesn't map onto calendar/mail,
// has only the "expose as an agent tool" path, so it showed up as a nameless box in the list;
// with two rows side by side the owner couldn't tell which vendor was which, and so couldn't
// tell which one to fill credentials for (F-C-56).
//
// Named by the supplier's own title (the provider) first: `calendar` and `mail` are seams, and a
// seam can now be filled by more than one supplier (a Google calendar and a CalDAV one) — naming
// both cards by the seam made them read identically ("calendar"), so the owner couldn't tell which
// provider a card configured. The seam is the section they sit under; the card names the provider.
// Falls back to the seam when a supplier declares no title, then to the id — **never blank**: a
// nameless actionable object looks, on screen, exactly like a load failure.
function cardName(entry: CatalogEntry): string {
  const named = [entry.title ?? '', entry.seam, entry.id].filter((s) => s !== '');
  return named[0] ?? '';
}

function CardHead(
  { name, connected, connecting }: { name: string; connected: boolean; connecting: boolean },
) {
  const t = useTranslations('adminIntegrations.supplierCard');
  return (
    <div className="sg-row">
      {/* The card name needs more weight than the fields inside it. It used to be `text-sm`,
          nearly level with the "not connected" to its right and the `bearer` / `TOKEN` below
          it — but this card is an **actionable object**, the fields are its content. The
          GOOGLE CALENDAR card in this same batch was already at this level; the three
          seam cards just hadn't caught up yet. */}
      <span
        data-testid="supplier-card-name"
        className="sg-7 font-serif text-lead tracking-[-0.01em] text-(--color-ink)"
      >
        {name}
      </span>
      <span data-testid="supplier-status" className="sg-3 sg-end mono text-meta text-(--color-muted)">
        {t(statusKey(connected, connecting))}
      </span>
    </div>
  );
}

// UnreadableNote — this instance can no longer read this credential (F-C-41).
//
// `INSTANCE_SECRET` really did get rotated once in prod: the backend came up fine, but this
// page rendered **every card** as `not connected` plus a row of empty boxes, not a single
// word about why on screen — a lie about the state of the world (the encrypted value and
// `connected_at` were both still there in the DB), and one that points to an action (re-enter
// credentials), so the owner ends up acting on a configuration they never actually read.
//
// This line sits right under the card name, because the problem is **this card**
// (same rule as F-C-23 putting a rejection right under the field that caused it). The wording
// never mentions the key or the ciphertext: all the owner needs to do is reconnect.
// ScopeShortfallNote — sits right below `connected`: **what this authorization can't do**
// (F-B-8).
//
// Why here: `connected` says "we're holding a token", but the owner reads it as "this
// connection can do whatever it's asked to do". Granting only `calendar.readonly` splits
// those apart — reads work, listing slots works, but writes never will, and that's why
// visitors lose the ability to book a meeting (F-B-8, already pulled from the tool list).
// This card is the only place the owner can see this at all, so the sentence has to sit
// right next to that word.
//
// It names **which scope is missing**, not "some actions are unavailable": the owner's next
// step is to check that box and reconnect, and they can't do that without a name.
function ScopeShortfallNote({ missing }: { missing: readonly string[] }) {
  const t = useTranslations('adminShell.supplierCard');
  return missing.length === 0 ? null : (
    <p
      data-testid="supplier-scope-shortfall"
      className="sg-7 mono text-meta text-(--color-accent)"
    >
      {t('scopeShortfall', { scopes: missing.join(', ') })}
    </p>
  );
}

// HelpNote — the block's own line on where its credential comes from ("都在ui里面写", owner,
// 2026-10-01): setting up Discord used to need instructions given in chat.
function HelpNote({ help }: { help: string }) {
  return help === '' ? null : <p className="sg-7 sm-supplier-help">{help}</p>;
}

function UnreadableNote({ unreadable }: { unreadable: boolean }) {
  const t = useTranslations('adminIntegrations.supplierErrors');
  return unreadable ? (
    <p
      data-testid="supplier-unreadable"
      className="sg-7 mono text-meta text-(--color-accent)"
    >
      {t('unreadable')}
    </p>
  ) : null;
}

// statusKey — connecting… (dance in progress; no "connected" substring, so expectConnected
// really waits for the round trip) / connected / not connected.
function statusKey(connected: boolean, connecting: boolean): string {
  return connecting ? 'statusConnecting' : connected ? 'statusConnected' : 'statusNotConnected';
}

// SchemeSelect — lets the owner pick an auth method when there's more than one securityScheme
// (renders even for a single scheme, so the assembly test still has something to select).
// Uncontrolled: the connection uses whichever scheme was set when the supplier was assembled
// (a single scheme is the only one there is); the option being present is enough for
// selectOption to use it.
function SchemeSelect({ schemes }: { schemes: readonly string[] }) {
  const t = useTranslations('adminIntegrations.supplierCard.scheme');
  return schemes.length === 0 ? null : (
    <LabeledRow label="signInWith">
      <SelectField testid="supplier-scheme-select" defaultValue={schemes[0]} mono>
        {schemes.map((s) => <option key={s} value={s}>{schemeLabel(t, s)}</option>)}
      </SelectField>
    </LabeledRow>
  );
}

// schemeLabel —— a scheme name from the provider's API description ("bearer", "manual:bearer") read
// as what the owner hands over ("an access token"). The option value stays the scheme name.
export function schemeLabel(t: ReturnType<typeof useTranslations>, scheme: string): string {
  const word = (scheme.split(':').pop() ?? scheme).toLowerCase();
  return t.has(word) ? t(word) : scheme;
}

// LabeledRow — a control the provider declares (sign-in method, callback address, permissions)
// gets a name on the label tracks, like every field above it. A single control is wrapped in the
// <label> (so the name is its name); a set of checkboxes is a group named by the caption.
function LabeledRow({ label, wide, group, children }: {
  label: 'signInWith' | 'callback' | 'permissions'; wide?: boolean; group?: boolean; children: ReactNode;
}) {
  const t = useTranslations('adminIntegrations.design.mail.field');
  const id = useId();
  const caption = <span id={id} className="sg-label">{t(label)}</span>;
  const body = <span className={wide ? 'sg-8' : 'sg-ctl'}>{children}</span>;
  return group
    ? <div className="sg-row" role="group" aria-labelledby={id}>{caption}{body}</div>
    : <label className="sg-row">{caption}{body}</label>;
}

function Fields({ hook }: { hook: SupplierCardHook }) {
  return (
    // One row per field: its label on the row's first two tracks, its control on the next five.
    // Rows sit 16 apart, so a label belongs to the control beside it, not to the row above.
    <div className="sg-panel">
      <StoredCredsNote show={hook.hasCredentials} />
      {hook.fields.map((key) => <CredField key={key} name={key} onChange={hook.setField} />)}
    </div>
  );
}

// CredField — one credential field, **with a label that stays**.
//
// These fields used to have only a placeholder: `host` / `port` / `username` / `password` /
// `from_address` / `from_name` / `tls` were seven identical-looking boxes, and a placeholder
// vanishes the instant you start typing — by the fourth field you can no longer tell which is
// which (half of UX-58). The field name was always in hand, it just never got rendered as a
// label.
//
// **This only fixes that half**: UX-58 also flagged "no grouping (connection params vs. send
// identity)" and "the `tls` field can't be answered from the form at all (boolean? starttls?
// port?)" — those two need the supplier to **declare** its own grouping and field
// descriptions (`CredentialForm` currently only has `Fields []string`), which is new data and
// belongs to the Result column.
//
// Text input has exactly one look in this product: an underline (`.sm-field-input`). These
// credential fields used to be **boxed**, so the same control had two different standards a
// screen apart (UX-59).
function CredField({ name, onChange }: {
  name: string; onChange: (k: string, v: string) => void;
}) {
  const t = useTranslations('adminIntegrations');
  const id = useId();
  // htmlFor, not a wrapping label: wrapped, the label also held the eye button ("client secret show").
  return (
    <div className="sg-row">
      <label htmlFor={id} className="sg-label">{credFieldLabel(t, name)}</label>
      <span className="sg-ctl">
        {isSecret(name) ? (
          <SecretInput
            id={id} testid={`supplier-field-${name}`} onChange={(v) => onChange(name, v)}
            className="sm-field-input sm-mono"
          />
        ) : (
          <input
            id={id}
            data-testid={`supplier-field-${name}`}
            {...idInputFor(name)}
            onChange={(e) => onChange(name, e.target.value)}
            className="sm-field-input sm-mono"
          />
        )}
      </span>
    </div>
  );
}

// StoredCredsNote — "this supplier already has credentials saved".
//
// The backend **never returns** a credential's value, only `has_credentials: true`
// (verified in supplier-security: credential-form only returns field names, not even a
// masked value — stronger than masking, which is correct). But the UI never caught that
// trade-off: a card that says `connected` sits above a row of empty boxes, and **"stored but
// hidden" looks exactly like "nothing configured"** (UX-65). The owner can't tell whether
// they need to re-enter it, and re-entering overwrites good credentials with nothing.
//
// Secrecy is unchanged; this just says out loud a fact the backend already knows: the value
// doesn't come back, but the backend has always been saying whether one **exists**.
function StoredCredsNote({ show }: { show: boolean }) {
  const t = useTranslations('adminShell.supplierCard');
  return show ? (
    <p
      data-testid="supplier-creds-stored"
      className="sg-7 mono text-meta text-(--color-muted)"
    >
      {t('credsStored')}
    </p>
  ) : null;
}

// isSecret — which credential fields should be masked (key/password/token).
function isSecret(key: string): boolean {
  return /secret|token|password|key/i.test(key);
}

// RedirectUri — oauth2 only: the callback URL the owner registers with the SaaS's OAuth
// client (read-only). **Must be an absolute URL**: the provider's console only accepts a
// full URI (F-C-32). Origin comes from whatever address the owner is currently using to
// visit this page — see lib/admin/redirect-uri.ts.
function RedirectUri({ id, authType }: { id: string; authType: string }) {
  const uri = useSupplierRedirectURI(id);
  return authType === 'oauth2' ? (
    <LabeledRow label="callback" wide>
      <input
        data-testid="supplier-redirect-uri"
        readOnly
        value={uri}
        className="sm-field-input sm-mono sm-field-xs"
      />
    </LabeledRow>
  ) : null;
}

function Scopes({ hook }: { hook: SupplierCardHook }) {
  return hook.scopes.length === 0 ? null : (
    <LabeledRow label="permissions" group>
    <span className="flex flex-col gap-1">
      {hook.scopes.map((scope) => (
        <label key={scope} className="sm-hit flex items-center gap-2 mono text-meta text-(--color-muted) break-all">
          <input
            type="checkbox"
            data-testid={`supplier-scope-${scope}`}
            // Already-granted scopes must show checked (F-C-33). This used to have neither
            // checked nor defaultChecked — so these boxes could only be written to, never
            // read back, and a live connection looked like it had no permissions at all.
            // Uses defaultChecked + key instead of a controlled input: checked state is owned
            // by the browser (setScope is already persisting it), and key carries `granted` so
            // that when the form re-fetches the granted scopes, this row rebuilds with the
            // new values.
            key={`${scope}:${hook.granted.includes(scope)}`}
            defaultChecked={hook.granted.includes(scope)}
            onChange={(e) => hook.setScope(scope, e.target.checked)}
          />
          {scope}
        </label>
      ))}
    </span>
    </LabeledRow>
  );
}

function Actions({ hook, name }: { hook: SupplierCardHook; name: string }) {
  const t = useTranslations('adminIntegrations.common');
  // Pending while connecting (aria-busy + sm-pending's "…"); a repeat press is ignored.
  const pending = usePending(hook.connecting);
  const [early, setEarly] = useState(false);
  const statusId = useId();
  // Until the derived form comes back, Connect doesn't know whether it should go through the OAuth
  // dance or connect in place: pressing it sent an oauth2 supplier down the non-dance path and the
  // owner read "The connection test failed." (F-C-60). It stays a button: a press before the form
  // is in says "still loading…" in the status line instead of connecting.
  const connect = () => (hook.ready ? hook.connect() : setEarly(true));
  const waiting = early && !hook.ready;
  return (
    <div className="sg-under flex flex-wrap items-center gap-4">
      <button
        type="button" {...pending.props(connect)}
        aria-describedby={statusId}
        data-ready={hook.ready}
        data-testid="supplier-connect-button"
        className="sm-pending sm-btn sm-btn-solid sm-btn-sm sm-hit"
      >
        {t('connect')}
      </button>
      <DisconnectButton hook={hook} name={name} />
      {/* Always mounted (role="status"), so "still loading…" is announced when it appears. */}
      <p id={statusId} role="status" className="mono text-meta text-(--color-muted)">
        {waiting ? t('stillLoading') : null}
      </p>
    </div>
  );
}

// DisconnectButton —— disconnecting takes the supplier away from visitors at once and has no undo
// (connecting again may mean signing in again) → it asks in place first.
function DisconnectButton({ hook, name }: { hook: SupplierCardHook; name: string }) {
  const t = useTranslations('adminIntegrations.supplierCard');
  return hook.connected ? (
    <ConfirmDelete
      label={t('disconnect')} name={name} testId="supplier-disconnect-button"
      onConfirm={hook.disconnect}
    />
  ) : null;
}

// ErrorLine —— always mounted (role=status); only its text changes, so a failure is announced.
// The translated line, then the service's own reason (quoted data, not product copy) when a
// connection test gave one.
function ErrorLine({ error, detail }: { error: SupplierErrorKey | ''; detail: string }) {
  const t = useTranslations('adminIntegrations.supplierErrors');
  return (
    <p role="status" data-testid="supplier-error" className="sg-under mono text-meta text-(--color-accent)">
      {error && t(error)}
      {detail && <span className="block text-(--color-muted)">{detail}</span>}
    </p>
  );
}
