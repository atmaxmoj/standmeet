// SupplierOps — on one card, the owner operations this supplier **declares itself**
// (backend internal/plugin/adapters/owner_op.go).
//
// Why this is a generic block instead of a hardcoded "send test email" button on the mail
// card: the declaration is already data — smtp's manifest lists suppliers.mail_test_send,
// the catalog carries it along, and this file just renders it as given. Adding an action
// means adding an entry to that supplier's manifest; this file doesn't change at all.
// Hardcoding it the other way would put the word "mail" into this generic layer, which is
// exactly what pulling owner-op out into a registry on the backend was meant to avoid.
//
// F-C-12: this panel didn't exist before. The operation, its routing, and failure
// classification were all wired end-to-end on the backend, and five e2e specs already
// exercised it — but all of them went through HTTP/MCP. The owner saves credentials, clicks
// Connect, sees `connected`, and then has no way to know whether mail can actually go out —
// the first real email is sent to a stranger without ever finding out.

'use client';

import { useTranslations } from 'next-intl';

import type { OwnerOp, OwnerOpField } from '@/lib/admin/use-supplier-catalog';
import { useSupplierOp, type SupplierOpHook } from '@/lib/admin/use-supplier-op';
import { idInputFor } from '@/lib/ui/identifier-input';
import { usePending } from '@/lib/ui/use-pending';

// onRan — after an operation finishes, the card has to go re-check its own status
// (F-C-45). These operations **can change connection state**: run a probe after revoking
// access and the backend marks this row disconnected right then, while the card's
// `connected` is still whatever was fetched when the page loaded. Without a refresh, the
// same screen would show two contradicting statements. Re-check after every run, success or
// failure — deciding "only this kind of failure needs a re-check" means recording that
// judgment separately for every operation, and the next one added will forget it.
export function SupplierOps({ ops, onRan }: { ops: readonly OwnerOp[]; onRan: () => void }) {
  return ops.length === 0 ? null : (
    <div className="sg-panel sg-rule">
      {ops.map((op) => <SupplierOpBlock key={op.name} op={op} onRan={onRan} />)}
    </div>
  );
}

function SupplierOpBlock({ op, onRan }: { op: OwnerOp; onRan: () => void }) {
  const hook = useSupplierOp(op, onRan);
  return (
    <div data-testid={`supplier-op-${hook.segment}`} className="sg-panel">
      <p className="sg-7 font-serif text-small text-(--color-muted)">{op.description}</p>
      <OpFields fields={op.fields ?? []} hook={hook} />
      <RunButton hook={hook} />
      <OpResult hook={hook} />
    </div>
  );
}

function OpFields({ fields, hook }: { fields: readonly OwnerOpField[]; hook: SupplierOpHook }) {
  return (
    <div className="sg-panel">
      {fields.map((f) => <OpField key={f.key} f={f} hook={hook} />)}
    </div>
  );
}

// OpField —— one declared field with its description shown above it as the visible label (the
// key alone, as a placeholder, vanished on typing and said nothing).
function OpField({ f, hook }: { f: OwnerOpField; hook: SupplierOpHook }) {
  return (
    <label className="sg-ctl flex flex-col gap-1">
      <span className="sm-smallcaps">{f.description ?? f.key}</span>
      <input
        data-testid={`supplier-op-field-${f.key}`}
        {...idInputFor(f.key)}
        type={inputType(f.type, f.key)}
        onChange={(e) => hook.setField(f.key, e.target.value, f.type ?? 'string')}
        className="sm-field-input sm-mono"
      />
    </label>
  );
}

// inputType — if the declaration says this field is a number, give it a number control.
// A declaration's scalar can only be one of these three types (any field that can't be
// derived gets rejected at load time), so there's no need for a fallback "just in case" branch.
// A string field takes the keyboard its name asks for (an email, a URL, a port).
function inputType(declared: string | null | undefined, key: string) {
  return declared === 'integer' || declared === 'number' ? 'number' : idInputFor(key).type;
}

function RunButton({ hook }: { hook: SupplierOpHook }) {
  const t = useTranslations('adminIntegrations.supplierOp');
  // Pending while it runs (aria-busy + sm-pending's "…", a repeat press ignored); the name stays "run".
  const pending = usePending(hook.running);
  return (
    <button
      type="button" {...pending.props(hook.run)}
      data-testid="supplier-op-run"
      className="sm-pending justify-self-start sm-btn sm-btn-ghost sm-btn-sm"
    >
      {t('run')}
    </button>
  );
}

// OpResult — the line shown after a run. Three cases are worded separately, because to the
// owner they're three different things: the request never reached the backend (their
// browser-to-instance leg failed) / the operation ran but failed (the backend's own
// classified message) / it succeeded (and which path it went out on).
function OpResult({ hook }: { hook: SupplierOpHook }) {
  return hook.outcome === null ? null : (
    <p data-testid="supplier-op-result" className={`mono text-meta ${RESULT_TONE[String(hook.outcome.reached && hook.outcome.ok)]}`}>
      <OpResultText outcome={hook.outcome} />
    </p>
  );
}

// RESULT_TONE —— accent only when the run failed; a success reads in ink.
const RESULT_TONE: Record<string, string> = {
  true: 'text-(--color-ink)',
  false: 'text-(--color-accent)',
};

function OpResultText({ outcome }: { outcome: NonNullable<SupplierOpHook['outcome']> }) {
  const t = useTranslations('adminIntegrations.supplierOp');
  return <>{resultSentence(outcome, t)}</>;
}

type Translate = ReturnType<typeof useTranslations<'adminIntegrations.supplierOp'>>;

function resultSentence(
  outcome: NonNullable<SupplierOpHook['outcome']>, t: Translate,
): string {
  return outcome.reached ? reachedSentence(outcome, t) : t('unreachable');
}

function reachedSentence(
  outcome: NonNullable<SupplierOpHook['outcome']>, t: Translate,
): string {
  return outcome.ok ? successSentence(outcome, t) : failureSentence(outcome.reason, t);
}

// successSentence — use the operation's own sentence when it gives one.
//
// The old sentence (`sent`) was written in an **email voice**: "accepted by the {kind}
// supplier — check your inbox to confirm it arrived". It lived in this generic component,
// so any other category's success message read as nonsense — a calendar self-check has no
// inbox. The failure sentence has always come from the operation itself (classified on the
// backend); the success sentence should have worked the same way from the start.
function successSentence(
  outcome: NonNullable<SupplierOpHook['outcome']>, t: Translate,
): string {
  return outcome.summary === '' ? t('sent', { kind: outcome.viaKind }) : outcome.summary;
}

// failureSentence — the failure line is used **verbatim from the backend**: it's already
// been classified there (fix the config / change the recipient / try again later), and
// wrapping it again here would only dilute it. When the backend gives no reason, don't make
// one up — say plainly that none was given, because "it gave no reason" is itself something
// worth knowing while troubleshooting.
function failureSentence(reason: string, t: Translate): string {
  return reason === '' ? t('failedNoReason') : reason;
}
