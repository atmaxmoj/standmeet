// SupplierList — suppliers the owner has configured (uploaded openapi + protocol), one row
// each: seam + status + origin badge (uploaded / built-in) + delete. The unified list
// (replaces a hand-rolled, gcal-specific card listed one at a time).
// Data comes from use-supplier-list (GET /api/admin/suppliers).

'use client';

import { useTranslations } from 'next-intl';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { SupplierCardBody } from '@/components/admin/sections/suppliers/SupplierCard';
import {
  originOf, type SupplierListHook, type SupplierRow,
} from '@/lib/admin/use-supplier-list';
import { useAction } from '@/lib/ui/use-action';

export function SupplierList({ hook }: { hook: SupplierListHook }) {
  const run = useAction();
  const t = useTranslations('adminIntegrations.suppliers');
  // Only lists owner-built (uploaded/protocol) suppliers; built-ins (configured gcal/smtp…)
  // are catalog cards and aren't re-rendered here — otherwise a configured built-in would show
  // up twice, as supplier-row-{id} (the card) and supplier-row-{seam} (this one),
  // colliding on testid.
  const uploaded = hook.suppliers.filter((c) => originOf(c) === 'uploaded');
  // The load-error hint is mounted outside the panel from the first render, so a failure is
  // announced even when the panel never mounts: empty vs. "failed to load" must stay
  // distinguishable to the owner (§2, never collapse silently into empty).
  return (
    <>
      <LoadError show={hook.loadError} />
      {uploaded.length === 0 ? null : (
        <div className="sg-panel mt-12">
          <AdminSectionHead aside={t('uploadedCount', { count: String(uploaded.length) })}>
            {t('uploadedHeading')}
          </AdminSectionHead>
          {uploaded.map((row) => (
            <SupplierRowItem
              key={row.id}
              row={row}
              onDelete={() => run(() => hook.remove(row.id), { key: `supplier-remove:${row.id}`, success: t('removedToast') })}
            />
          ))}
        </div>
      )}
    </>
  );
}

// LoadError — hint shown when the list failed to load (§2: an empty list must read
// differently from a load failure).
function LoadError({ show }: { show: boolean }) {
  const t = useTranslations('adminIntegrations.supplierList');
  // Always mounted; only its content changes, so the failure is announced when it appears.
  return (
    <div role="status">
      {show ? (
        <p data-testid="supplier-list-error" className="mt-12 mono text-meta text-(--color-accent)">{t('loadError')}</p>
      ) : null}
    </div>
  );
}

// SupplierRowItem — the family the owner uploaded themselves. **Shares the same body as the
// built-in card** (`SupplierCardBody`): seam name and status are rendered by it, this
// file only adds the extra "origin / kind / delete" row on top.
//
// This used to have only that extra row, no credentials form, no CONNECT — you could upload
// it in but never connect it (F-C-47). Category name and status are **allowed only one
// place to render**: they used to each be drawn here too (`supplier-status` used to belong
// to this row), and once the body was shared, CardHead owns them — otherwise a second string
// would sit stacked on the same spot.
function SupplierRowItem({ row, onDelete }: { row: SupplierRow; onDelete: () => Promise<void> }) {
  return (
    <li
      data-row="supplier"data-testid={`supplier-row-${row.seam}`}
      className="sg-panel sg-rule list-none"
    >
      <div className="sg-row is-center">
        <span className="sg-2 justify-self-start"><OriginBadge row={row} /></span>
        <span className="sg-5 mono text-meta text-(--color-faint)">{row.kind}</span>
        <span className="sg-3 sg-end"><DeleteControl seam={row.seam} onDelete={onDelete} /></span>
      </div>
      <SupplierCardBody entry={row} collapsed />
    </li>
  );
}

function OriginBadge({ row }: { row: SupplierRow }) {
  // The "not connected" copy must avoid the "connected" substring (test uses
  // .not.toHaveText); origin similarly avoids the other's keyword.
  return (
    <span
      data-testid="supplier-origin-badge"
      className="inline-flex items-center px-2 border border-(--color-rule) rounded-sm mono text-meta lowercase"
    >
      {originOf(row)}
    </span>
  );
}

// DeleteControl — delete → "can't be undone" + delete again / keep (two-step for a destructive
// action, with a way back). The first step's testid stays `supplier-delete-button`.
function DeleteControl({ seam, onDelete }: { seam: string; onDelete: () => Promise<void> }) {
  const t = useTranslations('adminIntegrations.supplierList');
  return (
    <ConfirmDelete label={t('delete')} name={seam} testId="supplier-delete-button" onConfirm={onDelete} />
  );
}
