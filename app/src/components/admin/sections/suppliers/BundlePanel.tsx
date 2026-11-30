// BundlePanel — install a block, and assemble blocks into bundles.
//
// The owner-facing half of `docs/design/plugin/frontend.md`. Two things live here that
// used to be spread across three screens and an MCP session:
//
//   • **install** — paste a manifest. A block is a directory and a declaration; nothing
//     about installing one should require us to ship a release.
//   • **assemble** — name a group, put blocks in it. A code points at a group, and
//     "what can this code do" becomes that group's list rather than a rule evaluated
//     over global ∧ role ∧ ¬code-deny.
//
// Removing a block is immediate, and the copy says so: there is no draining and no
// grace period (`block-model.md`), so an owner clicking remove is revoking access from
// sessions that are open right now. That is the behaviour they want in a hurry, and the
// one thing they must not be surprised by.

'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { HelpTip } from '@/components/admin/HelpTip';
import { isBadInput, useFieldError, type FieldError } from '@/components/admin/sections/field-error';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import { useBundles, type Bundle, type BundlesHook } from '@/lib/admin/use-bundles';
import { blockLabel, blockLabelOf, useBlocks, type BlockRow } from '@/lib/admin/use-blocks';
import { usePendingRun } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useToast } from '@/lib/ui/toast';
import { useAction, useActionState } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';
import { useReportError } from '@/lib/ui/use-report-error';

export function BundlePanel() {
  const t = useTranslations('adminIntegrations.blocks');
  const bundles = useBundles();
  const blocks = useBlocks();
  const { ensureLoaded } = bundles;
  const blocksLoad = blocks.ensureLoaded;
  useEffect(() => {
    void ensureLoaded();
    void blocksLoad();
  }, [ensureLoaded, blocksLoad]);

  return (
    <div className="sg-stack">
      <InstallPanel hook={bundles} />
      <section
        className="sg-panel"
        data-testid="bundle-panel"
      >
        <AdminSectionHead aside={<>{t('groupsKicker')}<HelpTip id="group" text={t('help.group')} label={t('help.group')} term={t('groupsKicker')} opens="left" /></>}>
          {t('groupsHeading')}
        </AdminSectionHead>
        <p className="sg-prose">{t('groupsIntro')}</p>
        <NewBundle hook={bundles} />
        <div className="sg-panel">
          {bundles.bundles.map((b) => (
            <BundleEditor key={b.name} bundle={b} hook={bundles} rows={blocks.rows} />
          ))}
        </div>
      </section>
    </div>
  );
}

// InstallPanel — the paste box.
//
// A textarea and nothing else on purpose: the manifest IS the block, so a form with a
// field per manifest key would be a second, lossier spelling of the same declaration —
// and it would need editing every time a block gains a field, which is exactly the cost
// this design exists to remove.
function InstallPanel({ hook }: { hook: BundlesHook }) {
  const t = useTranslations('adminIntegrations.blocks');
  const [manifest, setManifest] = useState('');
  const [run, busy] = useActionState();
  const pending = usePending(busy);
  const reasonId = useId();
  const { missing, gate } = useRequiredGate(reasonId);
  // The paste clears only after the install succeeded; a refusal keeps what was typed.
  const install = () => void run(async () => {
    await hook.install(manifest);
    setManifest('');
  }, { key: 'block-install', success: t('installedToast') });
  return (
    <section
      className="sg-panel"
      data-testid="block-install-panel"
    >
      <AdminSectionHead aside={t('installKicker')}><span id="block-install-heading">{t('installHeading')}</span></AdminSectionHead>
      <p className="sg-prose">{t('installIntro')}</p>
      <textarea
        data-testid="block-manifest-input"
        aria-labelledby="block-install-heading"
        value={manifest}
        onChange={(e) => setManifest(e.target.value)}
        spellCheck={false}
        aria-invalid={false}
        rows={8}
        placeholder={t('installPlaceholder')}
        className="border border-(--color-muted) p-4 mono text-meta rounded-sm bg-(--color-paper) text-(--color-ink) resize-y"
      />
      <button
        type="button"
        data-testid="block-install-submit"
        {...pending.props(() => gate([{ key: 'manifestRequired', testid: 'block-manifest-input', value: manifest }], install))}
        className="sm-pending justify-self-start sm-btn sm-btn-outline"
      >
        {t('install')}
      </button>
      <ReasonLine id={reasonId} testid="block-install-reason" text={missing && t(missing.key)} />
    </section>
  );
}

function NewBundle({ hook }: { hook: BundlesHook }) {
  const t = useTranslations('adminIntegrations.blocks');
  const [name, setName] = useState('');
  const [run, busy] = useActionState();
  const toast = useToast();
  const pending = usePending(busy);
  const reasonId = useId();
  const { missing, gate } = useRequiredGate(reasonId);
  // The only 400 a non-empty name can get is "a group with that name already exists" (the
  // backend sends it with no code): said under the name field, which takes focus.
  const nameErr = useBundleNameTaken(name);
  // The name clears only after the group was created; a refusal keeps what was typed.
  const create = () => void run(nameErr.guard(async () => {
    await hook.create(name);
    setName('');
    toast.success(t('groupCreatedToast'));
  }), { key: 'bundle-create' });
  return (
    <>
      <div className="sg-row is-end">
        {/* A visible name above the field: the placeholder alone vanishes on typing. The refusal
            reason sits under the field, outside the label (not part of its name). */}
        <div className="sg-5">
          <label className="flex flex-col gap-1">
            <span className="sm-smallcaps">{t('groupNameLabel')}</span>
            <input
              data-testid="bundle-new-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('groupNamePlaceholder')}
              aria-invalid={false}
              className="sm-field-input sm-mono"
            />
          </label>
          <FieldReason id={nameErr.reasonId} text={nameErr.reason} />
        </div>
        <button
          type="button"
          data-testid="bundle-new-create"
          {...pending.props(() => gate([{ key: 'groupNameRequired', testid: 'bundle-new-name', value: name }], create))}
          className="sm-pending sg-2 justify-self-start sm-btn sm-btn-outline"
        >
          {t('create')}
        </button>
      </div>
      <ReasonLine id={reasonId} testid="bundle-new-reason" text={missing && t(missing.key)} />
    </>
  );
}

function useBundleNameTaken(name: string): FieldError {
  const t = useTranslations('adminShell.errors');
  const match = useCallback((e: unknown) => (isBadInput(e) ? t('bundleNameTaken') : null), [t]);
  return useFieldError(match, 'bundle-new-name', name);
}

// ReasonLine —— always mounted and not live: the flagged field lists it in aria-describedby, so
// focus moving into the field reads it once.
function ReasonLine({ id, testid, text }: { id: string; testid: string; text: string | null }) {
  return (
    <p id={id} className="mono text-meta text-(--color-accent)" data-testid={testid}>
      {text}
    </p>
  );
}

function BundleEditor(
  { bundle, hook, rows }: { bundle: Bundle; hook: BundlesHook; rows: readonly BlockRow[] },
) {
  const members = new Set(bundle.blocks);
  return (
    <div
      className="sg-panel sg-rule"
      data-testid={`bundle-editor-${bundle.name}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="mono text-small text-(--color-ink)">{bundle.name}</span>
        <BundleHealth bundle={bundle} />
      </div>
      <ul className="sg-panel sg-list">
        {bundle.blocks.map((id) => (
          <MemberRow key={id} bundle={bundle.name} id={id} hook={hook} rows={rows} />
        ))}
      </ul>
      <AddableList bundle={bundle.name} hook={hook} rows={rows} members={members} />
    </div>
  );
}

// BundleHealth — the owner's third face of a failure.
//
// Rendered from stored state rather than from anything that happened while this page was
// open: `tests.md` §3 asks for a **persistent** entry, because a toast that appears if
// the owner happens to be looking is not a diagnosis. Absent when nothing failed — an
// always-present "0 problems" badge is noise the eye stops reading, which is how the one
// that matters gets missed.
function BundleHealth({ bundle }: { bundle: Bundle }) {
  return bundle.failures.length === 0 ? null : <Failed bundle={bundle} />;
}

function Failed({ bundle }: { bundle: Bundle }) {
  const t = useTranslations('adminIntegrations.blocks');
  return (
    <div className="w-full mt-2" data-testid={`bundle-health-${bundle.name}`}>
      <p className="mono text-meta text-(--color-accent)">
        {t('blocksFailed', { count: bundle.failures.length })}
      </p>
      <ul className="mt-1 flex flex-col gap-1">
        {bundle.failures.map((f) => (
          <li
            key={f.block_id}
            data-testid={`block-failure-${f.block_id}`}
            className="mono text-meta text-(--color-muted)"
          >
            <span className="text-(--color-ink)">{f.title}</span>
            {/* The child's own words. Never shown to a visitor — diagnosis is the
                owner's half, an outcome is the visitor's. */}
            <span className="block break-words text-(--color-faint)">{f.stderr}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MemberRow(
  { bundle, id, hook, rows }:
  { bundle: string; id: string; hook: BundlesHook; rows: readonly BlockRow[] },
) {
  const t = useTranslations('adminIntegrations.blocks');
  const run = useAction();
  const toast = useToast();
  const report = useReportError();
  // The block's own name (its title), not its id: an owner's skill has a UUID for an id.
  const label = blockLabelOf(rows, id);
  // Removing takes effect at once; putting the block back is one add, so the toast offers it
  // (undo instead of a question first).
  const undo = () => void run(() => hook.addBlock(bundle, id), { key: `bundle-add:${bundle}:${id}`, success: t('addedToast') });
  // The remove's own pending state: aria-busy + sm-pending while it runs, a second press ignored.
  const pending = usePendingRun();
  // The row leaves on success: focus goes to the next member's remove, never <body>.
  const away = useFocusAfterRemove();
  const remove = () => pending.run(() => { away.arm(); return hook.removeBlock(bundle, id).then(
    () => { toast.success(t('removedToast'), { label: t('undo'), onClick: undo }); },
    report,
  ); });
  return (
    <li className="sg-row sg-inline-sm is-pair py-1" data-row={`bundle-${bundle}`} data-testid={`bundle-member-${id}`}>
      <span className="sg-8 mono text-meta text-(--color-ink) truncate">
        {label}
        {carriesNet(id, rows) && (
          <span className="ml-1 text-(--color-muted)">{t('grantNet')}</span>
        )}
      </span>
      <button
        type="button"
        ref={away.ref} data-remove=""
        data-testid={`bundle-remove-${id}`}
        aria-label={`${t('remove')} ${label}`}
        onClick={remove}
        aria-busy={pending.busy}
        className="sm-hit sm-pending inline-flex items-center sg-2 sg-end mono text-meta text-(--color-muted) hover:text-(--color-accent)"
      >
        {t('remove')}
      </button>
    </li>
  );
}

// carriesNet — does this block reach the network.
//
// The argument for making a permission a block at all is that the owner ASSEMBLING it
// can see the permission (`isolation.md`). A block that reaches the network says so
// here; one that does not says nothing, and nothing is the honest rendering of an absent
// grant — omission fails closed, so there is no "net: off" to display.
function carriesNet(id: string, rows: readonly BlockRow[]): boolean {
  return rows.find((r) => r.id === id)?.grants?.includes('net') === true;
}

// AddableList — every block not already in this bundle.
//
// The whole installed set, filtered by membership, so a block installed a moment ago is
// addable without a reload. No search box: the number of blocks an instance has is small
// and the list is the point — an owner assembling a bundle is choosing from what they
// have, not looking something up.
function AddableList(
  { bundle, hook, rows, members }:
  { bundle: string; hook: BundlesHook; rows: readonly BlockRow[]; members: Set<string> },
) {
  const addable = rows.filter((r) => !members.has(r.id));
  return addable.length === 0
    ? null
    : <Addable bundle={bundle} hook={hook} addable={addable} />;
}

function Addable(
  { bundle, hook, addable }:
  { bundle: string; hook: BundlesHook; addable: readonly BlockRow[] },
) {
  return (
    <div className="flex flex-wrap gap-2 border-t border-(--color-rule)/40 pt-4">
      {addable.map((r) => <AddButton key={r.id} bundle={bundle} id={r.id} label={blockLabel(r)} hook={hook} />)}
    </div>
  );
}

// AddButton —— one button per block, so each add carries its own pending state.
function AddButton({ bundle, id, label, hook }: { bundle: string; id: string; label: string; hook: BundlesHook }) {
  const t = useTranslations('adminIntegrations.blocks');
  const run = useAction();
  const pending = usePending();
  return (
    <button
      type="button"
      data-testid={`bundle-add-${id}`}
      {...pending.props(() => run(() => hook.addBlock(bundle, id), { key: `bundle-add:${bundle}:${id}`, success: t('addedToast') }))}
      className="sm-hit sm-pending mono text-meta px-2 border border-(--color-rule) rounded-sm
                 text-(--color-muted) hover:text-(--color-ink)
                 hover:border-(--color-ink)/50"
    >
      {t('addBlock', { id: label })}
    </button>
  );
}
