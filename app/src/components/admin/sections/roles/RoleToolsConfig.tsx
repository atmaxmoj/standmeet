// RoleToolsConfig —— the **tool-grant editor** on the role card: which skills this role can
// use, which external MCP servers it may call.
//
// The top of /admin/roles says a role bundles "a set of skills, and which MCP servers it
// may call", and the api·mcp panel says, right after registering a server, "then attach it
// to a role under codes". But these two lists **used to be settable only once, in the
// "+ NEW ROLE" modal** — the card kept only the two read-only lines `SKILLS 0` /
// `MCP 0 servers` (F-D-9).
//
// The consequence isn't "inconvenient": `invited` and `public` are seeder-created and never
// went through that modal. So the default role every blank code falls back to **could never
// get any external MCP server**, and the owner's only way out was to create a new role and
// resend every code. The backend was never missing this ability: Update in
// usecase/roles.go always accepted corpus_uris + skill_ids + mcp_server_ids, and
// syncRoleJoins synced all three joins together — only the UI was missing.
//
// This is the same class of bug as F-A-11: there it was the corpus positive list locking
// once the role was created, fixed by RoleCorpusConfig. Shape copied from it: inline edit
// on the card → full PUT write-back (only these two lists change), frozen into subsequent
// sessions.

'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';

import { RoleMultiSelect } from '@/components/admin/sections/roles/RoleMultiSelect';
import { useMCPServers } from '@/lib/admin/use-mcp-servers';
import { isPublicRole, roleUpdatePayload, useRoles, type RoleView } from '@/lib/admin/use-roles';
import { RoleSaveBtn } from '@/components/admin/sections/roles/RoleSaveBtn';
import { useSkills } from '@/lib/admin/use-skills';
import { useActionState } from '@/lib/ui/use-action';

// The builtin public role **has no tools by definition** (the card's own words: "No skills, no
// MCP"), so this slot isn't an editor for it — the same branch as RoleCorpusConfig.
export function RoleToolsConfig({ role }: { role: RoleView }) {
  return isPublicRole(role) ? null : <EditableToolsConfig role={role} />;
}

function EditableToolsConfig({ role }: { role: RoleView }) {
  const t = useTranslations('adminAccess');
  const roles = useRoles();
  const [run, busy] = useActionState();
  const skills = useSkills();
  const mcp = useMCPServers();
  const [skillIDs, setSkillIDs] = useState<string[]>(() => [...role.skill_ids]);
  const [serverIDs, setServerIDs] = useState<string[]>(() => [...role.mcp_server_ids]);
  const onSave = useCallback(
    () => run(
      () => roles.updateRole(role.id, roleUpdatePayload(role, {
        skill_ids: skillIDs, mcp_server_ids: serverIDs,
      })),
      { key: `role-tools:${role.id}`, success: t('roles.toast.toolsUpdated', { name: role.name }) },
    ),
    [role, roles, run, skillIDs, serverIDs, t],
  );
  return (
    <div className="sm-adv-row">
      <span className="sm-adv-label">
        {t('common.tools')}
      </span>
      <div className="flex flex-col gap-3 min-w-0">
        <p className="sm-adv-help" data-testid="role-tools-help">
          {t('roleTools.help')}
        </p>
        <RoleMultiSelect
          label={t('roles.skillsLabel')}
          options={skills.skills.map((s) => ({ id: s.id, label: s.name }))}
          value={skillIDs}
          onChange={setSkillIDs}
          testid={`role-tools-skills-${role.name}`}
        />
        <RoleMultiSelect
          label={t('roles.mcpServersLabel')}
          options={mcp.servers.map((m) => ({ id: m.id, label: m.name }))}
          value={serverIDs}
          onChange={setServerIDs}
          testid={`role-tools-mcp-${role.name}`}
        />
        <RoleSaveBtn
          label={t('roleTools.save', { name: role.name })}
          testid="role-tools-save"
          dirty={[...skillIDs, '|', ...serverIDs].join() !== [...role.skill_ids, '|', ...role.mcp_server_ids].join()}
          busy={busy}
          onSave={onSave}
        />
      </div>
    </div>
  );
}
