// APIKeysPanel — the **outbound API key** block on /admin/api-mcp (F-K-1).
//
// Don't confuse this with the MCP keypair list on the same page
// ([[two-mcp-surfaces]]): that one is the Ed25519 keypair owner's own
// client uses to sign; this one is the `smk_` key a third-party program
// uses to hit `/api/pub/v1`.
//
// **Why this block has to exist**: before it, outbound keys only lived on
// owner-MCP, so a leaked key could only be revoked after owner had
// installed and run an MCP client. The bleeding-stop path shouldn't
// require installing a tool first. The design always meant the two
// surfaces to be twins (`docs/design/facade-directions.md:202-206`).
//
// Plaintext shows only at the moment it's minted; after that the list
// only keeps the prefix — this page must never become a place to harvest
// keys from.

'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { focusOnMount, useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';
import { ListPane } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { SelectField } from '@/components/atoms/SelectField';
import { useAPIKeys, type APIKeyItem } from '@/lib/admin/use-api-keys';
import { PickerSearchField } from '@/components/admin/PickerSearchField';
import { useRolePicker, type RolePicker } from '@/lib/admin/use-roles';
import { useAction, useActionState } from '@/lib/ui/use-action';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { usePendingRun } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useRefocusOnChange } from '@/lib/ui/refocus-on-change';

// MINT_REASON_ID —— the mint row's reason line; the field a failed press flags lists it in
// aria-describedby.
const MINT_REASON_ID = 'api-key-new-reason';

export function APIKeysPanel() {
  const t = useTranslations('adminIntegrations.apiKeys');
  const hook = useAPIKeys();
  // The roles list pages: the mint row's picker offers the first page, a search narrows it.
  const roles = useRolePicker();
  // "dismiss" takes the secret away: focus goes to the mint row's first field, never <body>.
  const panel = useRef<HTMLDivElement>(null);
  useRefocusOnChange(hook.justCreated === null, () => panel.current?.querySelector('input'));
  return (
    <div data-testid="api-keys-panel" className="sg-panel" ref={panel}>
      <AdminSectionHead aside={t('badge')}>{t('heading')}</AdminSectionHead>
      <p className="sg-prose">{t('intro')}</p>
      <NewSecret created={hook.justCreated} onDismiss={hook.dismissCreated} />
      <MintRow
        hook={hook}
        roles={roles}
        roleIDs={roles.page.items.map((r) => ({ id: r.id, name: r.name }))}
        fallbackRole={firstRoleID(roles.page.items)}
      />
      <KeyList keys={hook.keys} hook={hook} />
    </div>
  );
}

// firstRoleID — pure value lookup, not rendering; kept outside the
// component so the presentation layer stays at cyclo ≤3.
function firstRoleID(roles: readonly { id: string }[]): string {
  return roles[0]?.id ?? '';
}

// NewSecret — plaintext appears only this once. Copy must say "you can't
// get this back later", or owner will assume they can look at it again.
// **The null branch is handled in here**: keeps the call site branch-free
// (presentation layer stays at cyclo ≤3).
function NewSecret(
  { created, onDismiss }: { created: { secret: string } | null; onDismiss: () => void },
) {
  const t = useTranslations('adminIntegrations.apiKeys');
  return created === null ? null : (
    <div className="sg-panel sg-rule is-accent">
      <div className="sm-smallcaps">{t('secretOnce')}</div>
      <code data-testid="api-key-new-secret" className="mono text-small break-all block">
        {created.secret}
      </code>
      <button type="button" onClick={onDismiss} className="justify-self-start sm-btn sm-btn-ghost sm-btn-sm">
        {t('dismiss')}
      </button>
    </div>
  );
}

interface MintProps {
  hook: ReturnType<typeof useAPIKeys>;
  roles: RolePicker;
  roleIDs: { id: string; name: string }[];
  // fallbackRole — which role to use when none is picked yet. **The parent
  // component computes it and passes it down**: presentation layer stays at
  // cyclo ≤3, and putting the "take the first one" branch here would blow it.
  fallbackRole: string;
}

function MintRow({ hook, roles, roleIDs, fallbackRole }: MintProps) {
  const t = useTranslations('adminIntegrations.apiKeys');
  const ta = useTranslations('adminAccess');
  const [label, setLabel] = useState('');
  const [roleID, setRoleID] = useState('');
  const [run, busy] = useActionState();
  const { missing, gate } = useRequiredGate(MINT_REASON_ID);
  const create = () => {
    void run(async () => {
      await hook.createKey(label, roleID || fallbackRole);
      setLabel('');
    }, { key: 'api-key-mint' });
  };
  // The button stays enabled: a click with no label, or before a role exists, says why inline,
  // marks that field invalid and moves focus into it.
  const mint = () => gate(mintChecks(label, fallbackRole), create);
  return (
    <>
    <div className="sg-row is-end">
      <label className="sg-4 flex flex-col gap-1">
        <span className="sm-smallcaps">{t('labelField')}</span>
        <input
          data-testid="api-key-new-label" value={label} autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(e) => { setLabel(e.target.value); }}
          aria-invalid={false}
          className="sm-field-input" placeholder={t('labelPlaceholder')}
        />
      </label>
      {/* A div, not a label: PickerSearchField brings its own <label>, and labels cannot nest. */}
      <div className="sg-4 flex flex-col gap-1">
        <span id="api-key-new-role-label" className="sm-smallcaps">{t('roleField')}</span>
        <PickerSearchField
          value={roles.query} onChange={roles.setQuery} testid="api-key-new-role-search"
          placeholder={ta('roles.searchPlaceholder')}
        />
        {/* SelectField instead of a bare <select> — dropdowns must have one
            look only (the gate check-one-select left by UX-47 caught me
            red-handed). */}
        <SelectField
          testid="api-key-new-role" value={roleID} aria-labelledby="api-key-new-role-label"
          onChange={(e) => { setRoleID(e.target.value); }}
        >
          {roleIDs.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </SelectField>
      </div>
      <button
        type="button" data-testid="api-key-new-create"
        // **No request without a role to assume.** The role list arrives async; a click before it
        // is back would leave `assumed_role_id` empty and the backend always 400s
        // ([[button-that-cannot-be-wired]]). The button stays enabled and the click names the gap
        // inline (mintMissing) instead of sending.
        aria-busy={busy}
        onClick={mint}
        className="sg-2 sg-end justify-self-start sm-btn sm-btn-solid sm-btn-sm sm-hit sm-pending"
      >
        {t('mint')}
      </button>
    </div>
    <MintReasonLine reason={missing} />
    </>
  );
}

// mintChecks —— what a key needs before it can be minted: a label, and a role to assume (the
// role list arrives async; until then the select is the field to look at).
function mintChecks(label: string, fallbackRole: string): Required[] {
  return [
    { key: 'labelRequired', testid: 'api-key-new-label', value: label },
    { key: 'roleRequired', testid: 'api-key-new-role', value: fallbackRole },
  ];
}

// MintReasonLine —— why a mint press did nothing. Always mounted and not live: the flagged field
// lists its id in aria-describedby, so focus moving into it reads the reason once.
function MintReasonLine({ reason }: { reason: Required | null }) {
  const t = useTranslations('adminIntegrations.apiKeys');
  return (
    <p id={MINT_REASON_ID} className="mono text-meta text-(--color-accent)" data-testid="api-key-new-reason">
      {reason === null ? null : t(reason.key)}
    </p>
  );
}


// KeyList — the three states go through ListPane (F-L-53: this spot was
// caught the moment `check-one-empty-state` was widened).
// "no keys yet · generate one to wire up your first AI client" is a line
// owner will take at face value: on a failed fetch it reads as "this
// instance has no keys", when the truth may be that the keys he already
// handed out are still in active use.
function KeyList({ keys, hook }: { keys: readonly APIKeyItem[]; hook: ReturnType<typeof useAPIKeys> }) {
  const t = useTranslations('adminIntegrations.apiKeys');
  return (
    <ListPane
      status={hook.status}
      count={keys.length}
      empty={<div className="sm-empty mono text-meta text-(--color-faint)">{t('empty')}</div>}
    >
      <ul className="sg-panel sg-list">
        {keys.map((k) => <KeyRow key={k.id} row={k} hook={hook} />)}
      </ul>
      <LoadMore page={hook.page} testid="api-keys-load-more" />
    </ListPane>
  );
}

const ROW_BASE = 'sg-row sg-rule sg-inline-sm';

// A revoked row's words are solid faint ink (never opacity: faded text loses contrast unevenly).
// TONE[live] colours the label and the prefix; the status word is faint either way.
const TONE: Record<string, { row: string; prefix: string }> = {
  true: { row: ROW_BASE, prefix: 'text-(--color-muted)' },
  false: { row: `${ROW_BASE} text-(--color-faint)`, prefix: 'text-(--color-faint)' },
};

// KeyRow — one row per key. **Only the prefix shows**, plaintext never does.
//
// A revoked row **fades into the background** (UX-91, the same rule as
// UX-88 on the codes side): this table answers "whose program can connect
// right now", and a revoked row used to sit at the same visual weight as a
// live one, differing only by one word. Fade weight, not content — owner
// still needs to look up who an old key was ever given to.
function KeyRow({ row, hook }: { row: APIKeyItem; hook: ReturnType<typeof useAPIKeys> }) {
  const t = useTranslations('adminIntegrations.apiKeys');
  const live = row.status === 'active';
  const tone = TONE[String(live)]!;
  return (
    <li data-row="api-key" className={tone.row}>
      <span id={`api-key-label-${row.id}`} className="sg-4 font-serif text-body">{row.label}</span>
      <code className={`sg-2 mono text-meta ${tone.prefix}`}>{row.prefix}…</code>
      <span className="sg-2 mono text-meta uppercase tracking-[0.14em] text-(--color-faint)">
        {live ? t('statusActive') : t('statusRevoked')}
      </span>
      {live ? <RevokeControls row={row} hook={hook} /> : null}
    </li>
  );
}

function RevokeControls({ row, hook }: { row: APIKeyItem; hook: ReturnType<typeof useAPIKeys> }) {
  const t = useTranslations('adminIntegrations.apiKeys');
  const [asking, setAsking] = useState(false);
  // Cancel closes the question: focus returns to REVOKE (the question's cancel took it on open).
  const trigger = useReturnFocus(asking);
  // A revoke leaves the row faded with no controls: focus goes to the next live row's REVOKE, else
  // the previous one's, else the panel heading (focus-after-remove; arm(true): the row stays).
  const away = useFocusAfterRemove<HTMLSpanElement>();
  const id = `api-key-revoke-btn-${row.id}`;
  return (
    <>
      {/* Named "revoke <key label>": every live row has a REVOKE, so the row's label joins the name. */}
      <button
        type="button" data-testid={`api-key-revoke-${row.label}`} data-remove=""
        ref={trigger} id={id} aria-labelledby={`${id} api-key-label-${row.id}`}
        aria-expanded={asking}
        onClick={() => setAsking((a) => !a)}
        className="sg-2 sg-end sm-btn sm-btn-ghost sm-btn-sm sm-hit"
      >
        {t('revoke')}
      </button>
      {asking ? <RevokeConfirm row={row} hook={hook} onCancel={() => setAsking(false)} away={away} /> : null}
    </>
  );
}

// RevokeConfirm —— revoking is irreversible (a key is not kept in a trash), so the row asks first,
// in the page: the question on its own line under the row, with the revoke and a way back.
function RevokeConfirm({
  row, hook, onCancel, away,
}: { row: APIKeyItem; hook: ReturnType<typeof useAPIKeys>; onCancel: () => void; away: ReturnType<typeof useFocusAfterRemove<HTMLSpanElement>> }) {
  const t = useTranslations('adminIntegrations.apiKeys');
  const tc = useTranslations('adminAccess.common');
  const run = useAction();
  const pending = usePendingRun();
  const id = `api-key-revoke-confirm-btn-${row.id}`;
  return (
    <span ref={away.ref} role="group" aria-labelledby={`api-key-revoke-q-${row.id}`} className="flex flex-wrap items-center gap-4">
      <span id={`api-key-revoke-q-${row.id}`} className="font-serif text-body text-(--color-ink)">{t('revokeConfirm')}</span>
      <button
        type="button" data-testid={`api-key-revoke-confirm-${row.label}`}
        id={id} aria-labelledby={`${id} api-key-label-${row.id}`}
        aria-busy={pending.busy}
        onClick={() => pending.run(() => { away.arm(true); return run(async () => { await hook.revokeKey(row.id); }); })}
        className="sm-hit sm-pending sm-btn sm-btn-accent sm-btn-sm"
      >
        {t('revoke')}
      </button>
      <button type="button" ref={focusOnMount} onClick={onCancel} className="sm-btn sm-btn-ghost sm-btn-sm sm-hit">
        {tc('cancel')}
      </button>
    </span>
  );
}
