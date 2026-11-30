// RoleProviderConfig —— the **provider selector + gas-metering toggle** on the role card.
//
// The two live together because they're two halves of one thing: which tank of gas to draw
// from, and whether to meter that tank. Metering a provider that was never fueled still does
// nothing — both switches have to be set.
//
// Selectable at role creation but not after = that field was effectively write-once
// (description suffered the same bug). Same shape as the card's other local saves: edit →
// immediate full PUT write-back (via roleUpdatePayload, other fields untouched).

import { useTranslations } from 'next-intl';
import { useCallback, useId } from 'react';

import { ProviderSelect } from '@/components/admin/atoms/ProviderSelect';
import {
  roleUpdatePayload, useRoles, type RoleView, type WriteRoleInput,
} from '@/lib/admin/use-roles';
import { useAction } from '@/lib/ui/use-action';

export function RoleProviderConfig({ role }: { role: RoleView }) {
  const t = useTranslations('adminAccess');
  const roles = useRoles();
  const run = useAction();
  const save = useCallback(
    (patch: Partial<WriteRoleInput>) => void run(
      () => roles.updateRole(role.id, roleUpdatePayload(role, patch)),
      { success: t('roles.toast.providerUpdated', { name: role.name }) },
    ),
    [role, roles, run, t],
  );
  const captionId = useId();
  return (
    <div className="sm-adv-row">
      <span id={captionId} className="sm-adv-label">
        {t('common.provider')}
      </span>
      <div className="flex flex-col gap-2 min-w-0">
        {/* The row's visible caption on the left names the select (aria-labelledby). */}
        <ProviderSelect
          value={role.provider_id}
          onChange={(providerID) => save({ provider_id: providerID })}
          inheritLabel={t('roleCreate.providerDefault')}
          testid={`role-provider-${role.name}`}
          labelledBy={captionId}
        />
        <GaugeToggle role={role} save={save} />
      </div>
    </div>
  );
}

function GaugeToggle({
  role, save,
}: { role: RoleView; save: (patch: Partial<WriteRoleInput>) => void }) {
  const t = useTranslations('adminAccess');
  const helpId = useId();
  // The box sits on the column line with a short label after it; the long text is help below.
  return (
    <>
      <label className="sm-hit inline-flex items-center gap-2 cursor-pointer self-start">
        <input
          type="checkbox"
          className="shrink-0"
          checked={role.gas_metered}
          onChange={(e) => save({ gas_metered: e.target.checked })}
          aria-describedby={helpId}
          data-testid={`role-gas-metered-${role.name}`}
        />
        <span className="font-serif text-small text-(--color-ink)">{t('common.gasShort')}</span>
      </label>
      <p id={helpId} className="sm-adv-help">
        {t('roleGas.help')}
      </p>
    </>
  );
}
