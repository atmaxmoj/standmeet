// RoleCorpusConfig —— the **corpus URI editor** on the role card (the owner's control panel
// for gate 1).
//
// Corpus admission is this product's core access control: a role = "a positive list of
// corpus URIs the agent can read" (in /admin/roles's own words). But this positive list
// **used to be writable only once, in the "+ NEW ROLE" modal** — once the role existed, the
// card kept only the read-only number `CORPUS · N URIs`, and the owner could never edit it
// again (F-A-11).
//
// The consequence isn't "inconvenient": the owner had no way to narrow an over-broad grant.
// `subjectivity://**` grants record notes (CV: real name / education / employer) alongside
// stance notes together, and the only fix is to make it per-entry — that edit action didn't
// exist in the GUI.
//
// All genres are treated the same (wiki / output / writing / subjectivity share one glob
// syntax, none is special):
//   wiki://thinking/**            an entire branch
//   subjectivity://standpoint     grants just this one entry (a match-any positive list,
//                                 granularity as fine as needed)
//
// Shape copied from RoleDockConfig: inline edit on the card → full PUT write-back (only
// corpus_uris changes), frozen into subsequent sessions.

import { useTranslations } from 'next-intl';
import { useCallback, useId, useState } from 'react';

import { CorpusScopePicker } from '@/components/admin/sections/corpus/CorpusScopePicker';
import { RoleSaveBtn } from '@/components/admin/sections/roles/RoleSaveBtn';
import { roleUpdatePayload, useRoles, type RoleView } from '@/lib/admin/use-roles';
import { useActionState } from '@/lib/ui/use-action';

// PUBLIC_ROLE_NAME —— the builtin public role's name (backend access.PublicRoleName, must
// not be renamed).
const PUBLIC_ROLE_NAME = 'public';

// RoleCorpusConfig —— the public identity **has no positive list**, so this slot isn't an
// editor, it's a statement.
//
// It used to show the same row of checkboxes as other roles, with `wiki — all of it` lit
// up. Those three entries were default values seeded at claim time that the owner never
// chose — but sitting on the settings page, checked, saying "all of it", they read like a
// decision. So the same fact ended up with two copies of data: the per-entry `published`
// toggle, and this glob list. Neither side knew about the other, and the result was a
// stranger with no code reading notes marked PRIVATE (F-D-7).
//
// Now this slot just states where the one true source of that data lives: **the toggle the
// owner flips on each entry's own card**.
export function RoleCorpusConfig({ role }: { role: RoleView }) {
  return role.name === PUBLIC_ROLE_NAME
    ? <PublicCorpusNote />
    : <EditableCorpusConfig role={role} />;
}

function PublicCorpusNote() {
  const t = useTranslations('adminAccess');
  return (
    <div className="sm-adv-row">
      <span className="sm-adv-label">
        {t('common.corpus')}
      </span>
      <div className="flex flex-col gap-2 min-w-0">
        <CorpusSummary text={t('roles.meta.published')} />
        <p
          className="sm-adv-help"
          data-testid="role-corpus-public-note"
        >
          {t('roleCorpus.publicIsPublished')}
        </p>
      </div>
    </div>
  );
}

// CorpusSummary —— the stored scope in one line ("2 URIs"), first in the card's one corpus row.
function CorpusSummary({ text }: { text: string }) {
  return (
    <span className="mono text-meta text-(--color-muted)" data-testid="role-meta-corpus">
      {text}
    </span>
  );
}

function EditableCorpusConfig({ role }: { role: RoleView }) {
  const t = useTranslations('adminAccess');
  const roles = useRoles();
  const [run, busy] = useActionState();
  const [text, setText] = useState(() => role.corpus_uris.join('\n'));
  const id = useId();
  const onSave = useCallback(
    () => run(
      () => roles.updateRole(role.id, roleUpdatePayload(role, { corpus_uris: parseURIs(text) })),
      { key: `role-corpus:${role.id}`, success: t('roles.toast.corpusUpdated', { name: role.name }) },
    ),
    [role, roles, run, text, t],
  );
  return (
    <div className="sm-adv-row">
      <span className="sm-adv-label">
        {t('common.corpus')}
      </span>
      <div className="flex flex-col gap-2 min-w-0">
        <CorpusSummary text={t('roles.meta.uris', { n: role.corpus_uris.length })} />
        <p className="sm-adv-help" data-testid="role-corpus-help">
          {t('roleCorpus.help')}
        </p>
        {/* Read-scope and citability are two different axes (see CitableField): point the owner
            to where the "visible but not cited" switch actually lives, so they don't hunt for it
            here. */}
        <p
          className="font-serif text-small text-(--color-faint)"
          data-testid="role-corpus-citability-note"
        >
          {t('roleCorpus.citabilityNote')}
        </p>
        {/*
          Check boxes on the real tree (F-A-14). The hand-typed box stays and stays synced
          side-by-side — a glob the picker can't recognize (no tree row corresponds to it)
          can only be edited there, and the owner needs to see the full text of the grant.
        */}
        <CorpusScopePicker
          value={parseURIs(text)}
          onChange={(next) => setText(next.join('\n'))}
          testid={`role-corpus-picker-${role.name}`}
        />
        <label htmlFor={id} className="mono text-meta text-(--color-faint) mt-1">
          {t('common.byHand')}
        </label>
        {/* The field and its hint share one cell: the hint sits its own 4px under the field. */}
        <div className="flex flex-col">
          <textarea
            id={id}
            className="border border-(--color-muted) px-3 py-2 bg-(--color-paper) text-small font-mono min-h-24"
            value={text}
            placeholder={'wiki://thinking/**\nsubjectivity://standpoint\noutput://public/**'}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={`${id}-hint`}
            data-testid={`role-corpus-uris-${role.name}`}
            spellCheck={false}
          />
          <span id={`${id}-hint`} className="sm-field-hint">
            {t('common.rawDenied')}
          </span>
        </div>
        <RoleSaveBtn
          label={t('roleCorpus.save')}
          testid={`role-corpus-save-${role.name}`}
          dirty={text !== role.corpus_uris.join('\n')}
          busy={busy}
          onSave={onSave}
        />
      </div>
    </div>
  );
}

// parseURIs —— textarea → positive list (one entry per line, trimmed, blank lines dropped).
// Same parsing as RoleCreateModal.
function parseURIs(text: string): string[] {
  return text.split('\n').map((s) => s.trim()).filter((s) => s !== '');
}
