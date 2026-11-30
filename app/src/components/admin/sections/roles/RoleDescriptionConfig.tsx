// RoleDescriptionConfig —— the **description editor** on the role card. description used to
// be writable only once, in the "+ NEW ROLE" modal; once the role existed, the card printed
// it as a read-only line the owner could never edit again (found during a manual owner
// audit: a placeholder description named D was stuck unchangeable). Shape copied from
// RoleDockConfig/RoleGhostConfig: inline edit on the card → full PUT write-back (via
// roleUpdatePayload, expressing only the description change, every other field preserved
// as-is).

import { useTranslations } from 'next-intl';
import { useCallback, useId, useState } from 'react';

import { RoleSaveBtn } from '@/components/admin/sections/roles/RoleSaveBtn';
import { roleUpdatePayload, useRoles, type RoleView } from '@/lib/admin/use-roles';
import { useActionState } from '@/lib/ui/use-action';

export function RoleDescriptionConfig({ role }: { role: RoleView }) {
  const t = useTranslations('adminAccess');
  const roles = useRoles();
  const [run, busy] = useActionState();
  const [text, setText] = useState<string>(role.description);
  const id = useId();
  const onSave = useCallback(
    () => run(
      () => roles.updateRole(role.id, roleUpdatePayload(role, { description: text.trim() })),
      { key: `role-about:${role.id}`, success: t('roles.toast.aboutUpdated', { name: role.name }) },
    ),
    [role, roles, run, text, t],
  );
  return (
    <div className="sm-adv-row">
      <label htmlFor={id} className="sm-adv-label">
        {t('roleDesc.label')}
      </label>
      <div className="flex flex-col gap-2 min-w-0">
        {/* rows=2 **plus** resize-none meant the owner could neither see the back half of
            what they wrote nor drag the box bigger. Both system roles' about text runs
            four or five lines of prose, so the card text cut off mid-sentence
            ("…the code that goes out when you" then nothing — seen live while taking
            screenshots). Same class of bug as UX-61: the edit box smaller than the thing
            it edits. */}
        <textarea
          id={id}
          className="w-full min-w-0 bg-transparent border-b border-(--color-muted) py-1 font-serif text-small text-(--color-muted) resize-y"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('roleDesc.placeholder')}
          data-testid={`role-desc-input-${role.name}`}
        />
        <RoleSaveBtn
          label={t('roleDesc.save', { name: role.name })}
          testid={`role-desc-save-${role.name}`}
          dirty={text !== role.description}
          busy={busy}
          onSave={onSave}
        />
      </div>
    </div>
  );
}
