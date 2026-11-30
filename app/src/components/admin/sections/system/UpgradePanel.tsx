// UpgradePanel — the "upgrade" card at the top of /admin/system.
//
// The "check for updates" button used to be **unwired**: no onClick, no backend to ask.
// Now it calls `instance.upgrade_check` and decides what it becomes from the answer —
// all branching lives in use-upgrade's `upgradeView` (presentation layer has none);
// this component just hands the key it returns to t().
//
// Two things matter, both handled there:
//   - The button only says "upgrade" when it can actually be pressed. An instance with
//     no redeploy path wired says so honestly and states how to upgrade instead —
//     offering an action that can't work is worse than not offering it.
//   - What shows after upgrading is a **measured** result. The backend can only report
//     "the request went out"; the hook firing, the orchestrator redeploying, and the
//     version staying byte-for-byte unchanged (compose pins the tag) can all be true
//     at once.
//
// Layout: the line takes 8 tracks, the button ends on the last column.

'use client';

import { useTranslations } from 'next-intl';

import { useUpgrade, upgradeView } from '@/lib/admin/use-upgrade';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

export function UpgradePanel() {
  const t = useTranslations('adminShell.system');
  const u = useUpgrade();
  const run = useAction();
  const v = upgradeView(u);
  // Pending, not disabled: while a check or an apply runs the button is aria-busy and a repeat
  // press is ignored (lib/ui/use-pending), so it is never greyed out. Its words stay fixed;
  // sm-pending adds the aria-hidden "…", and the line above says what is happening.
  const pending = usePending(v.busy);
  return (
    <div
      className="col-span-full grid grid-cols-subgrid items-baseline gap-y-2 mb-12"
      data-testid="system-upgrade"
    >
      {/* The button comes first: on a phone it sits above the line, so a longer status never
          moves it. From lg both share row 1, the line on tracks 1–8 and the button on 9–10. */}
      <button
        type="button"
        data-testid="upgrade-button"
        {...pending.props(() => run(() => v.canApply ? u.apply() : u.runCheck()))}
        className="sm-btn sm-btn-outline sm-btn-sm sm-pending col-span-full lg:col-span-2 lg:col-start-9 lg:row-start-1 justify-self-start lg:justify-self-end"
      >{t(v.buttonKey, v.buttonParams)}</button>
      <div
        role="status"
        className="col-span-full lg:col-span-8 lg:col-start-1 lg:row-start-1 mono text-meta text-(--color-muted)"
        data-testid="upgrade-line"
      >{t(v.lineKey, v.lineParams)}</div>
    </div>
  );
}
