// SupplierAddModal —— the admin suppliers "+ add" modal. Its tiles are the built-in catalog, the
// same set the page's "N available" counts. Picking a tile closes the modal and hands the id to the
// page, which opens that card's connect form (onPick). A service not in the list is assembled from
// its API description behind the "not in the list" disclosure; a failure shows inside the modal and
// the modal stays open.
//
// Design source: docs/design/project/admin.js SupplierAddModal.

'use client';

import { useTranslations } from 'next-intl';

import { ModalShell } from '@/components/admin/modals/ModalShell';
import { SupplierSpecIngest } from '@/components/admin/SupplierSpecIngest';
import { doesKey, useCardName } from '@/components/admin/sections/suppliers/SupplierCard';
import type { CatalogEntry } from '@/lib/admin/use-supplier-catalog';
import type { AssembleFn, AssembleState } from '@/lib/admin/use-supplier-upload';

interface Props {
  entries: readonly CatalogEntry[];
  onClose: () => void;
  onPick: (id: string) => void;
  onAssemble: AssembleFn;
  // assemble —— the result of one assembly: when id is non-null, the form yields to that card
  // (credentials + Connect); when error is non-empty, the failure is shown inside the modal
  // (the modal covers the whole page, so a page-level toast wouldn't be seen by the owner).
  assemble: AssembleState;
}

export function SupplierAddModal({ entries, onClose, onPick, onAssemble, assemble }: Props) {
  const t = useTranslations('adminShell.supplierAdd');
  // A native modal (ModalShell): Esc, focus inside, an inert page; a scrim tap no longer drops a
  // half-filled form.
  return (
    <ModalShell
      onClose={onClose} kicker={t('catalogCount', { n: entries.length })} title={t('tagline')}
      maxWidth={760} closeTestId="supplier-modal-close"
    >
      <div className="sm-supplier-modal-body">
        <SupplierGrid entries={entries} onPick={onPick} />
        <OwnService onAssemble={onAssemble} assemble={assemble} />
      </div>
    </ModalShell>
  );
}

// OwnService — a service not in the list is the rare, technical path (an API description), so it
// sits after the list behind one disclosure.
function OwnService({ onAssemble, assemble }: {
  onAssemble: AssembleFn; assemble: AssembleState;
}) {
  const t = useTranslations('adminShell.supplierAdd');
  return (
    <details className="border-t border-(--color-rule) pt-4">
      <summary className="sm-hit cursor-pointer list-none mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)">
        <span className="sm-g-more">{t('ownService')}</span>
      </summary>
      <div className="pt-4">
        <SupplierSpecIngest onAssemble={onAssemble} assemble={assemble} />
      </div>
    </details>
  );
}

function SupplierGrid({ entries, onPick }: { entries: readonly CatalogEntry[]; onPick: (id: string) => void }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5">
      {entries.map((e) => (
        <SupplierTypeCard key={e.id} entry={e} onPick={() => onPick(e.id)} />
      ))}
    </div>
  );
}

// A tile says what the card it opens says: the card's name and what connecting it adds.
function SupplierTypeCard({ entry, onPick }: { entry: CatalogEntry; onPick: () => void }) {
  const t = useTranslations('adminIntegrations.design.mail.does');
  const name = useCardName(entry);
  return (
    <button
      type="button" onClick={onPick}
      data-testid={`supplier-card-${entry.id}`}
      className="sm-hit sm-supplier-card text-left"
    >
      <span className="sm-supplier-card-name">{name}</span>
      <span className="block font-serif text-(--color-muted) text-small mt-2">{t(doesKey(entry))}</span>
    </button>
  );
}
