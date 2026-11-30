// MCPServersPanel — CRUD for owner-registered external MCP servers (tools
// the agent calls outbound). owner loads in an MCP server obtained elsewhere
// (URL + optional auth header), then attaches it to an access code via
// roles. The `/mcp-servers` backend is fully real; auth value is encrypted
// at rest.
//
// Same visual language as the supplier panel (crosshair card + mono
// kicker).
//
// Each row also carries a **read-only probe** (check): ask that server
// whether it answers and what tools it has. Without it, all the evidence
// on an ext-MCP row is the URL owner himself pasted in (F-D-8).

'use client';

import { useCallback, useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { useFieldError } from '@/components/admin/sections/field-error';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { SecretInput } from '@/components/atoms/SecretInput';
import { APIError } from '@/lib/api/api-error';
import { ListPane } from '@/components/admin/ListPane';
import { useMCPServers, type CreateMCPServerInput, type MCPProbe, type MCPServersHook, type MCPServerView } from '@/lib/admin/use-mcp-servers';
import { useAction } from '@/lib/ui/use-action';
import { idInputFor } from '@/lib/ui/identifier-input';
import { usePending } from '@/lib/ui/use-pending';

type FormState = Record<'name' | 'url' | 'authName' | 'authValue', string>;
const EMPTY: FormState = { name: '', url: '', authName: '', authValue: '' };

export function MCPServersPanel() {
  const hook = useMCPServers();
  const run = useAction();
  const t = useTranslations('adminIntegrations.mcpServers');
  // remove is a destructive action → both success and failure end in a
  // toast (failure is no longer silent: owner must know a delete didn't
  // take).
  const removeWithToast = useCallback(
    (id: string) => run(() => hook.remove(id), { key: `mcp-remove:${id}`, success: t('removedToast') }),
    [hook, run, t],
  );
  return (
    <section
      className="sg-panel"
      data-testid="mcp-servers-panel"
    >
      <Head count={hook.servers.length} />
      <Intro />
      <ListPane status={hook.status} count={hook.servers.length} empty={<ServerListEmpty />}>
        <ServerList servers={hook.servers} onRemove={removeWithToast} onCheck={hook.check} />
      </ListPane>
      <AddForm hook={hook} />
    </section>
  );
}

function Head({ count }: { count: number }) {
  const t = useTranslations('adminIntegrations.mcpServers');
  return (
    <AdminSectionHead aside={t('count', { count: String(count) })}>
      {t('heading')}
    </AdminSectionHead>
  );
}

function Intro() {
  const t = useTranslations('adminIntegrations.mcpServers');
  return (
    <p className="sg-prose italic">
      {t('intro')}
    </p>
  );
}

function ServerList({
  servers, onRemove, onCheck,
}: {
  servers: readonly MCPServerView[];
  onRemove: (id: string) => Promise<void>;
  onCheck: (id: string) => Promise<MCPProbe>;
}) {
  return (
    <ul className="sg-panel sg-list" data-testid="mcp-servers-list">
      {servers.map((s) => (
        <ServerRow key={s.id} server={s} onRemove={onRemove} onCheck={onCheck} />
      ))}
    </ul>
  );
}

function ServerListEmpty() {
  const t = useTranslations('adminIntegrations.mcpServers');
  return <p className="mono text-meta text-(--color-faint)">{t('empty')}</p>;
}

// Probe — "was it asked, and what did it answer" for this row. idle shows
// nothing at all: a server that was never asked is **no evidence**, not
// "unreachable" — the two must never look the same.
type Probe =
  | { state: 'idle' }
  | { state: 'asking' }
  | { state: 'answered'; tools: readonly string[] }
  | { state: 'failed'; reason: string; code: string };

function ServerRow({
  server, onRemove, onCheck,
}: {
  server: MCPServerView;
  onRemove: (id: string) => Promise<void>;
  onCheck: (id: string) => Promise<MCPProbe>;
}) {
  const t = useTranslations('adminIntegrations.mcpServers');
  const [probe, setProbe] = useState<Probe>({ state: 'idle' });
  const unreachable = t('probeUnreachable');
  const ask = useCallback(() => {
    setProbe({ state: 'asking' });
    void runProbe(onCheck, server.id, setProbe, unreachable);
  }, [onCheck, server.id, unreachable]);
  return (
    <li
      className="sg-row sg-rule"
      data-row="mcp-server"data-testid={`mcp-server-${server.id}`}
    >
      <div className="sg-row">
        <span className="sg-3 font-serif text-(--color-ink) text-body">{server.name}</span>
        <span className="sg-5">
          <span className="mono text-meta text-(--color-muted) break-all">{server.url}</span>
          <AuthBadge name={server.auth_header_name} />
        </span>
        <span className="sg-2 sg-end flex flex-wrap items-center justify-end gap-x-4">
          <RowAction testid="mcp-server-check" busy={probe.state === 'asking'} onClick={ask} />
          {/* Removing cannot be undone (the stored auth value goes with it) → it asks first. */}
          <ConfirmDelete
            label={t('remove')} name={server.name} testId={`mcp-server-delete-${server.id}`}
            onConfirm={() => onRemove(server.id)}
          />
        </span>
      </div>
      <ProbeLine probe={probe} />
    </li>
  );
}

async function runProbe(
  onCheck: (id: string) => Promise<MCPProbe>, id: string, set: (p: Probe) => void,
  unreachable: string,
): Promise<void> {
  try {
    const res = await onCheck(id);
    set({ state: 'answered', tools: res.tools });
  } catch (e) {
    set(probeFailure(e, unreachable));
  }
}

// probeFailure — reads a thrown value as "it failed, for what reason, of
// what kind". An empty code means it wasn't the API answering (e.g. network
// down), and then reason is all there is to say.
function probeFailure(e: unknown, unreachable: string): Probe {
  return {
    state: 'failed',
    reason: e instanceof Error ? e.message : unreachable,
    code: e instanceof APIError ? e.code : '',
  };
}

// ProbeLine — the probe's receipt. **State the real result**: if it
// answered, report tool names (owner needs to recognize "is this the one I
// meant to attach", a count alone doesn't let him); if it didn't answer,
// report the real reason. "Clicked and nothing happened" is what this row
// used to look like.
// The status region is always mounted; only what is inside it changes, so the answer is announced.
function ProbeLine({ probe }: { probe: Probe }) {
  return <div role="status">{probe.state === 'idle' ? null : <ProbeSaid probe={probe} />}</div>;
}

type SaidProbe = Exclude<Probe, { state: 'idle' }>;
type DoneProbe = Exclude<SaidProbe, { state: 'asking' }>;

function ProbeSaid({ probe }: { probe: SaidProbe }) {
  return probe.state === 'asking' ? <ProbeAsking /> : <ProbeDone probe={probe} />;
}

function ProbeDone({ probe }: { probe: DoneProbe }) {
  return probe.state === 'failed'
    ? <ProbeFailed reason={probe.reason} code={probe.code} />
    : <ProbeAnswered tools={probe.tools} />;
}

// ProbeAsking gets **its own** testid: "asking" is not a result. Sharing
// `check-result` would point that name at an in-progress sentence before
// there's any answer yet (same failure as [[names-that-lie]]).
function ProbeAsking() {
  const t = useTranslations('adminIntegrations.mcpServers');
  return (
    <p
      data-testid="mcp-server-check-pending"
      className="mono text-meta text-(--color-faint)"
    >
      {t('checking')}
    </p>
  );
}

// ProbeFailed — failures come in kinds, and owner's next move differs by
// kind (F-D-15): credential rejected → go fix the token; no one answered →
// go fix the URL. **Branch on code, not on message text** — matching
// sentence text would silently fall back to the default line the moment the
// server rewords its message. The default line stays: for an unrecognized
// code, telling the real reason is still better than saying "something
// went wrong".
const PROBE_SAID: Record<string, string> = {
  mcp_server_refused_auth: 'checkRefused',
  mcp_server_no_answer: 'checkNoAnswer',
};

function ProbeFailed({ reason, code }: { reason: string; code: string }) {
  const t = useTranslations('adminIntegrations.mcpServers');
  const key = PROBE_SAID[code];
  return (
    <ProbeText tone="accent">
      {key === undefined ? t('checkFailed', { reason }) : t(key)}
    </ProbeText>
  );
}

function ProbeAnswered({ tools }: { tools: readonly string[] }) {
  const t = useTranslations('adminIntegrations.mcpServers');
  return (
    <ProbeText tone="muted">
      {t('checkTools', { count: tools.length })}
      <ToolNames tools={tools} />
    </ProbeText>
  );
}

// ProbeText — the row shown **after the probe finishes** (success or
// failure). The in-progress state never goes through here.
function ProbeText({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <p
      data-testid="mcp-server-check-result"
      className={`mono text-meta break-words ${toneClass(tone)}`}
    >
      {children}
    </p>
  );
}

function ToolNames({ tools }: { tools: readonly string[] }) {
  return tools.length === 0 ? null : <span>{` · ${tools.join(', ')}`}</span>;
}

type Tone = 'muted' | 'accent';

function toneClass(tone: Tone): string {
  return tone === 'accent' ? 'text-(--color-accent)' : 'text-(--color-faint)';
}

// RowAction — the read-only probe on the right of a row (remove is ConfirmDelete beside it).
// Pending, not disabled: aria-busy + sm-pending while the probe runs, a repeat press ignored, and
// the name stays "check" (the line below says "checking").
function RowAction({
  testid, busy, onClick,
}: {
  testid: string; busy: boolean; onClick: () => void;
}) {
  const t = useTranslations('adminIntegrations.mcpServers');
  const pending = usePending(busy);
  return (
    <button
      type="button"
      {...pending.props(onClick)}
      data-testid={testid}
      className="sm-hit sm-pending inline-flex items-center mono text-meta tracking-[0.12em] uppercase hover:underline shrink-0 text-(--color-muted)"
    >
      {t('check')}
    </button>
  );
}

function AuthBadge({ name }: { name: string }) {
  return name === '' ? null : <AuthBadgeText name={name} />;
}

function AuthBadgeText({ name }: { name: string }) {
  const t = useTranslations('adminIntegrations.mcpServers');
  return <span className="mono text-meta text-(--color-faint) ml-2">{t('authBadge', { name })}</span>;
}

// MCP_SERVER_REASON_ID —— the add form's reason line; the flagged field lists it in aria-describedby.
const MCP_SERVER_REASON_ID = 'mcp-server-add-reason';

function AddForm({ hook }: { hook: MCPServersHook }) {
  const t = useTranslations('adminIntegrations.mcpServers');
  const [form, setForm] = useState<FormState>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof FormState) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const tr = useTranslations('adminIntegrations.required');
  const { missing, gate } = useRequiredGate(MCP_SERVER_REASON_ID);
  // A name that is already taken is said under the name field, which takes focus.
  const nameErr = useFieldError('name', 'mcp-server-name', form.name);
  // onAdd hands the add's promise to usePending, so the button is busy while it runs and a second
  // press is ignored. Nothing missing → the job starts; something missing → undefined, not busy.
  const onAdd = () => {
    let job: Promise<void> | undefined;
    gate(requiredFields(form), () => {
      job = runAdd({ hook, form, setForm, setError, addError: t('addError'), take: nameErr.take });
    });
    return job;
  };
  return (
    <div className="sg-panel sg-rule">
      <div className="sg-row">
        <Field label={t('fieldName')} testid="mcp-server-name" value={form.name}
          onChange={set('name')} placeholder="my-tools">
          <FieldReason id={nameErr.reasonId} text={nameErr.reason} />
        </Field>
        <Field label={t('fieldUrl')} testid="mcp-server-url" value={form.url}
          onChange={set('url')} placeholder="https://mcp.example.com/mcp" />
      </div>
      <div className="sg-row">
        <Field label={t('fieldAuthName')} testid="mcp-server-auth-name" value={form.authName}
          onChange={set('authName')} placeholder="Authorization" />
        <Field label={t('fieldAuthValue')} testid="mcp-server-auth-value" value={form.authValue}
          onChange={set('authValue')} placeholder="Bearer …" secret />
      </div>
      <AddButton onAdd={onAdd} />
      <p id={MCP_SERVER_REASON_ID} className="mono text-meta text-(--color-accent)" data-testid="mcp-server-add-reason">
        {missing && tr(missing.key)}
      </p>
      <AddError error={error} />
    </div>
  );
}

function requiredFields(form: FormState): Required[] {
  return [
    { key: 'mcpName', testid: 'mcp-server-name', value: form.name },
    { key: 'mcpUrl', testid: 'mcp-server-url', value: form.url },
  ];
}

// runAdd —— a name the server says is taken goes under the name field (take); any other failure
// goes to the line under the button.
async function runAdd({ hook, form, setForm, setError, addError, take }: {
  hook: MCPServersHook; form: FormState;
  setForm: (f: FormState) => void; setError: (e: string | null) => void;
  addError: string; take: (e: unknown) => boolean;
}): Promise<void> {
  setError(null);
  const res = await hook.create(toInput(form));
  const failed = () => take(res.cause) || setError(res.error ?? addError);
  res.ok ? setForm(EMPTY) : failed();
}

function toInput(form: FormState): CreateMCPServerInput {
  return {
    name: form.name.trim(),
    url: form.url.trim(),
    auth_header_name: form.authName.trim(),
    auth_header_value: form.authValue,
  };
}

function AddButton({ onAdd }: { onAdd: () => Promise<void> | undefined }) {
  const t = useTranslations('adminIntegrations.mcpServers');
  const pending = usePending();
  return (
    <button
      type="button"
      {...pending.props(onAdd)}
      data-testid="mcp-server-add"
      // ADD is the one submit action in this section, same category as
      // GENERATE / SAVE, so it looks the same (UX-76②). It used to be
      // ghost-styled (gray text, no border) — next to a row of filled-in
      // inputs that read as disabled.
      className="justify-self-start sm-btn sm-btn-solid sm-btn-sm sm-hit sm-pending"
    >
      {t('add')}
    </button>
  );
}

// AddError —— always mounted; only its text changes, so the failure is announced when it appears.
function AddError({ error }: { error: string | null }) {
  return <p role="status" className="mono text-meta text-(--color-accent)" data-testid="mcp-server-error">{error ?? ''}</p>;
}

// children —— what sits right under the input (the name's refusal reason).
function Field({
  label, testid, value, onChange, placeholder, secret, children,
}: {
  label: string; testid: string; value: string;
  onChange: (v: string) => void; placeholder: string; secret?: boolean; children?: ReactNode;
}) {
  // children sit outside the <label>, so they do not join the field's accessible name. The label
  // names the field by id and does not wrap it: wrapped, it also held the eye button ("token show").
  const id = useId();
  return (
    <div className="sg-5">
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
          {label}
        </label>
        {secret === true ? (
          <SecretInput
            id={id} testid={testid} value={value} onChange={onChange} placeholder={placeholder}
            className="sm-field-input sm-mono"
          />
        ) : (
          <input
            id={id}
            {...idInputFor(testid)}
            data-testid={testid}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            // false until the add finds it empty; useRequiredGate sets true and back.
            aria-invalid={false}
            className="sm-field-input sm-mono"
          />
        )}
      </div>
      {children}
    </div>
  );
}
