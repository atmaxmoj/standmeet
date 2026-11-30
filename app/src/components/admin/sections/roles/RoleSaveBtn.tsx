// RoleSaveBtn —— the one save slot every control group on the role card uses: an outline button at
// the end of the group, on the control column's left line, with a "not saved" mark while the
// group differs from the stored role.

'use client';

import { useTranslations } from 'next-intl';

import { usePending } from '@/lib/ui/use-pending';

export function RoleSaveBtn({ label, testid, dirty, busy, onSave }: {
  label: string;
  testid: string;
  dirty: boolean;
  busy: boolean;
  onSave: () => Promise<void>;
}) {
  const t = useTranslations('adminAccess');
  // usePending: aria-busy while the save runs (the caller's flag or the returned promise), and a
  // repeat press meanwhile is ignored rather than sent twice.
  const pending = usePending(busy);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        {...pending.props(onSave)}
        data-testid={testid}
        className="sm-pending sm-btn sm-btn-outline sm-btn-sm"
      >
        {label}
      </button>
      {dirty && (
        <span className="mono text-meta text-(--color-muted)" data-testid={`${testid}-dirty`}>
          {t('common.notSaved')}
        </span>
      )}
    </div>
  );
}
