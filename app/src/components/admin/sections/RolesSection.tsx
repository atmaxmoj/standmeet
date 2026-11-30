// RolesSection —— /admin/roles. Design source docs/design/project/admin.js
// RolesSection (1124-1174). Two-column cards: each card has slug + [system] pill + description +
// five metadata lines (prompt/corpus/skills/mcp/codes) + edit/delete actions (public
// has no delete). The create modal is split out to roles/RoleCreateModal.tsx to keep max-lines.

'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { HEADER_ACTION_CLS, SectionHeader } from '@/components/admin/SectionHeader';
import { RoleCreateModal } from '@/components/admin/sections/roles/RoleCreateModal';
import { RoleCorpusConfig } from '@/components/admin/sections/roles/RoleCorpusConfig';
import { RoleToolsConfig } from '@/components/admin/sections/roles/RoleToolsConfig';
import { RoleDescriptionConfig } from '@/components/admin/sections/roles/RoleDescriptionConfig';
import { RoleDockConfig } from '@/components/admin/sections/roles/RoleDockConfig';
import { RoleProviderConfig } from '@/components/admin/sections/roles/RoleProviderConfig';
import { RoleGhostConfig } from '@/components/admin/sections/roles/RoleGhostConfig';
import { RoleWaypointsConfig } from '@/components/admin/sections/roles/RoleWaypointsConfig';
import { ListPane } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { SelectField } from '@/components/atoms/SelectField';
import { totalLabel } from '@/lib/state/create-paged-store';
import { usePrompts, type PromptView } from '@/lib/admin/use-prompts';
import {
  roleUpdatePayload, useRoles, type RolesHook, type RoleView, type WriteRoleInput,
} from '@/lib/admin/use-roles';
import { useAction } from '@/lib/ui/use-action';
import { useEffectErrorToast } from '@/lib/ui/toast';

const SUB = 'col-span-full grid grid-cols-subgrid';

export function RolesSection() {
  const t = useTranslations('adminAccess');
  const hook = useRoles();
  const [creating, setCreating] = useState(false);
  // One role is open at a time, named by its name: `?role=<name>` (a code card's role link) opens
  // it on arrival, and a role just created opens itself.
  const [open, setOpen] = useState<string | null>(useSearchParams().get('role'));
  const createRole = useCallback(
    async (input: WriteRoleInput) => {
      const created = await hook.createRole(input);
      setOpen(created.name);
      return created;
    },
    [hook],
  );
  useEffectErrorToast(hook.error);
  // The root div is the section's subgrid (columns 3–12); each role under it is a subgrid too, so a
  // role's name, every setting's label (2 tracks) and every setting's body (8) share column lines.
  return (
    <div>
      <SectionHeader
        kicker={t('roles.kicker')}
        slug="roles"
        count={titleCount(hook)}
        action={<NewRoleBtn onClick={() => setCreating(true)} />}
      />
      <Intro />
      <RolesBody hook={hook} open={open} onToggle={(name) => toggleRole(name, open, setOpen)} />
      <RoleCreateModalSlot
        open={creating}
        onClose={() => setCreating(false)}
        createRole={createRole}
      />
    </div>
  );
}

function NewRoleBtn({ onClick }: { onClick: () => void }) {
  const t = useTranslations('adminAccess');
  return (
    <button
      type="button"
      data-testid="role-new"
      onClick={onClick}
      className={HEADER_ACTION_CLS}
    >
      {t('roles.new')}
    </button>
  );
}

function RoleCreateModalSlot({
  open, onClose, createRole,
}: {
  open: boolean;
  onClose: () => void;
  createRole: RolesHook['createRole'];
}) {
  // modal: success → returns RoleView (modal handles its own toast + close); failure → thrown to the
  // modal, which says a taken name under the name field and reports anything else, and **stays
  // open** so the owner sees the error, fixes it, and retries.
  const onCreate = useCallback(
    (input: WriteRoleInput): Promise<RoleView | null> => createRole(input), [createRole],
  );
  return open ? <RoleCreateModal onClose={onClose} onCreate={onCreate} /> : null;
}

// titleCount —— the server's total (the list pages), never the loaded rows.
function titleCount(hook: RolesHook): string {
  return totalLabel(hook.page.total, String);
}

function Intro() {
  const t = useTranslations('adminAccess');
  return (
    <p className="font-serif text-body text-(--color-muted) mb-8 lg:col-span-7">
      {t.rich('roles.intro', { em: (chunks) => <em>{chunks}</em> })}
    </p>
  );
}

// RolesBody —— the three outcomes are handed to ListPane to sort out (F-N-7). This used to be
// `loading ? skeleton : (length === 0 ? empty state : list)` — no error branch, so after a 500
// the page would say "no roles yet" while the instance actually has three.
type OpenProps = { open: string | null; onToggle: (name: string) => void };

// toggleRole —— one role open at a time. Opening one closes the one above it, which can be a
// thousand pixels tall, so after that render the pressed head is brought back into view
// ('nearest': a head still on screen does not move).
function toggleRole(name: string, open: string | null, setOpen: (v: string | null) => void): void {
  setOpen(open === name ? null : name);
  requestAnimationFrame(() => document.querySelector(`[data-testid="role-toggle-${name}"]`)?.scrollIntoView({ block: 'nearest' }));
}

function RolesBody({ hook, ...o }: { hook: RolesHook } & OpenProps) {
  return (
    <ListPane status={hook.status} count={hook.roles.length} empty={<EmptyRoles />}>
      <RoleList hook={hook} {...o} />
      <LoadMore page={hook.page} testid="roles-load-more" />
    </ListPane>
  );
}

function RoleList({ hook, open, onToggle }: { hook: RolesHook } & OpenProps) {
  return (
    <ul
      className={`${SUB} list-none p-0 m-0`}
      data-testid="role-list"
    >
      {hook.roles.map((r) => (
        <li key={r.id} data-row="role"data-testid={`role-row-${r.name}`} className={`${SUB} border-t border-(--color-ink)`}>
          <RoleRowHead role={r} open={open === r.name} onToggle={() => onToggle(r.name)} />
          {open === r.name ? <RoleCard role={r} onDelete={hook.deleteRole} /> : null}
        </li>
      ))}
    </ul>
  );
}

// RoleRowHead —— a role closed is one row: its name (the toggle; aria-expanded carries open/closed,
// sm-g-more draws ▸ / ▾ from it), one line of what it is for, and how many codes use it. The same
// mechanism as a code's row.
function RoleRowHead({ role, open, onToggle }: { role: RoleView; open: boolean; onToggle: () => void }) {
  const t = useTranslations('adminAccess');
  return (
    <div className={`${SUB} gap-y-1 py-4 items-baseline`}>
      <button
        type="button" onClick={onToggle} aria-expanded={open} data-testid={`role-toggle-${role.name}`}
        className="sm-hit col-span-4 lg:col-span-3 text-left font-serif text-lead truncate sm-g-more"
      >
        {role.name}
      </button>
      <span className="order-last lg:order-none col-span-full lg:col-span-5 font-serif text-small text-(--color-muted) truncate" data-testid={`role-summary-${role.name}`}>
        {role.description || t('common.noneDash')}
      </span>
      <span className="col-span-2 flex flex-col items-end gap-1 mono text-meta text-(--color-muted)">
        <span data-testid={`role-count-${role.name}`}>{t('roles.meta.activeCodes', { n: role.active_codes })}</span>
        {role.is_builtin && (
          <span className="tracking-[0.14em] uppercase" data-testid="role-system-pill">{t('common.systemPill')}</span>
        )}
      </span>
    </div>
  );
}

function EmptyRoles() {
  const t = useTranslations('adminAccess');
  return (
    <p className="font-serif text-body italic text-(--color-muted)" data-testid="role-list">
      {t('roles.empty')}
    </p>
  );
}

function RoleCard({
  role, onDelete,
}: { role: RoleView; onDelete: (id: string) => Promise<void> }) {
  return (
    <article className={`${SUB} pb-8`}>
      {role.is_builtin ? null : <RoleDeleteBtn role={role} onDelete={onDelete} />}
      <RoleDescriptionConfig role={role} />
      <RoleMetaGrid role={role} />
      <RolePromptRow role={role} />
      <RoleProviderConfig role={role} />
      <RoleCorpusConfig role={role} />
      <RoleToolsConfig role={role} />
      <RoleDockConfig role={role} />
      <RoleWaypointsConfig role={role} />
      <RoleGhostConfig role={role} />
    </article>
  );
}

// RolePromptRow —— #103: shows and lets you edit the prompt attached to a role (references the
// prompts library). Picking a different one / clearing it → updateRole does a full rewrite (PUT),
// useAction toasts on both success/failure (the owner needs to know if the change didn't take).
// Before this, the card only offered delete — you couldn't see or change the attached prompt.
function RolePromptRow({ role }: { role: RoleView }) {
  const t = useTranslations('adminAccess');
  const hook = usePrompts();
  const roles = useRoles();
  const run = useAction();
  const onPick = useCallback(
    (promptID: string) => run(
      () => roles.updateRole(role.id, roleUpdatePayload(role, {
        prompt_id: promptID === '' ? null : promptID,
      })),
      { success: t('roles.toast.promptUpdated', { name: role.name }) },
    ),
    [role, roles, run, t],
  );
  return (
    <label className="sm-adv-row">
      <span className="sm-adv-label">
        {t('common.prompt')}
      </span>
      <RolePromptSelect role={role} prompts={hook.prompts} onPick={onPick} />
    </label>
  );
}

function RolePromptSelect({
  role, prompts, onPick,
}: {
  role: RoleView;
  prompts: readonly PromptView[];
  onPick: (promptID: string) => void;
}) {
  const t = useTranslations('adminAccess');
  return (
    <SelectField
      mono
      value={role.prompt_id ?? ''}
      onChange={(e) => onPick(e.target.value)}
      testid={`role-prompt-${role.name}`}
    >
      <option value="">{t('common.noneDash')}</option>
      {prompts.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </SelectField>
  );
}

function RoleDeleteBtn({
  role, onDelete,
}: { role: RoleView; onDelete: (id: string) => Promise<void> }) {
  const t = useTranslations('adminAccess');
  const run = useAction();
  // delete cannot be undone (no trash) → it asks in place first; both success/failure end with a
  // toast (the owner must know when the delete didn't take).
  const handleDelete = useCallback(
    () => run(() => onDelete(role.id), { success: t('roles.toast.deleted', { name: role.name }) }),
    [onDelete, role.id, role.name, run, t],
  );
  return (
    <ConfirmDelete
      label={t('common.delete')} name={role.name} testId={`role-delete-${role.name}`}
      onConfirm={handleDelete}
      className="col-span-full justify-self-end pb-3"
    />
  );
}

function RoleMetaGrid({ role }: { role: RoleView }) {
  const t = useTranslations('adminAccess');
  // Each cell carries a **stable id** (drives the testid, never translated) plus a translated
  // label and value — decoupling the two so a translated label can't shift a testid (F-N-3).
  // The corpus line lives in the card's one corpus row (RoleCorpusConfig), not here a second time.
  const cells: ReadonlyArray<readonly [string, string, string, boolean]> = [
    ['skills', t('roles.meta.skills'), String(role.skill_ids.length), false],
    ['mcp', t('roles.meta.mcp'), t('roles.meta.servers', { n: role.mcp_server_ids.length }), false],
    ['codes', t('roles.meta.codes'),
      t('roles.meta.activeCodes', { n: role.active_codes }), role.active_codes > 0],
  ];
  return (
    <div className={`${SUB} gap-y-2 py-3 border-t border-(--color-rule)/60 items-baseline`}>
      {cells.map(([id, label, value, highlight]) => (
        <RoleMetaCell key={id} id={id} label={label} value={value} highlight={highlight} />
      ))}
    </div>
  );
}

function RoleMetaCell({
  id, label, value, highlight,
}: { id: string; label: string; value: string; highlight: boolean }) {
  return (
    <>
      <span className="col-span-2 sm-adv-label">
        {label}
      </span>
      <span
        className={`col-span-4 sm:col-span-10 lg:col-span-8 mono text-meta ${highlight ? 'text-(--color-ink)' : 'text-(--color-muted)'}`}
        data-testid={`role-meta-${id}`}
      >
        {value}
      </span>
    </>
  );
}
