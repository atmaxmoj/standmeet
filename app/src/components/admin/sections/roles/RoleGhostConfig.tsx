// RoleGhostConfig —— F-A-10 ghost-evidence rule toggle on the role card. On → a content-type
// steering ghost must carry corpus evidence (a non-terminal waypoint with no evidence is not
// offered as a lead; terminal waypoints like booking are unaffected). Save → updateRole
// writes require_ghost_evidence back in full (other fields untouched), frozen into
// subsequent sessions; a code can override it.

import { useTranslations } from 'next-intl';
import { useCallback, useId, useState } from 'react';

import { RoleSaveBtn } from '@/components/admin/sections/roles/RoleSaveBtn';
import { roleUpdatePayload, useRoles, type RoleView } from '@/lib/admin/use-roles';
import { useActionState } from '@/lib/ui/use-action';

export function RoleGhostConfig({ role }: { role: RoleView }) {
  const t = useTranslations('adminAccess');
  const roles = useRoles();
  const [run, busy] = useActionState();
  const helpId = useId();
  const stored = role.require_ghost_evidence ?? false;
  const [requireEvidence, setRequire] = useState<boolean>(stored);
  const onSave = useCallback(
    () => run(
      () => roles.updateRole(role.id, roleUpdatePayload(role, {
        require_ghost_evidence: requireEvidence,
      })),
      { key: `role-ghost:${role.id}`, success: t('roles.toast.ghostUpdated', { name: role.name }) },
    ),
    [role, roles, run, requireEvidence, t],
  );
  return (
    <div className="sm-adv-row">
      <span className="sm-adv-label">
        {t('roleGhost.label')}
      </span>
      <div className="flex flex-col gap-2 min-w-0">
        {/* The box sits on the column line with a short label after it; the long text is help below. */}
        <label className="sm-hit inline-flex items-center gap-2 cursor-pointer self-start" data-testid="role-ghost-evidence">
          <input
            type="checkbox"
            className="shrink-0"
            checked={requireEvidence}
            onChange={(e) => setRequire(e.target.checked)}
            aria-describedby={helpId}
            data-testid="role-ghost-evidence-toggle"
          />
          <span className="font-serif text-small text-(--color-ink)">{t('common.ghostShort')}</span>
        </label>
        <p id={helpId} className="sm-adv-help">
          {t('roleGhost.help')}
        </p>
        <RoleSaveBtn
          label={t('roleGhost.save', { name: role.name })}
          testid="role-ghost-save"
          dirty={requireEvidence !== stored}
          busy={busy}
          onSave={onSave}
        />
      </div>
    </div>
  );
}

