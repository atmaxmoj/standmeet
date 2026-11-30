// SuppliersSection —— /admin/suppliers.
//
// What's really wired: built-in cards (CatalogCards ← /suppliers/catalog: gcal/smtp…
// owner fills credentials and hits Connect), suppliers the owner uploads as
// OpenAPI/protocol supplier (SupplierList + SupplierAddModal, a real POST to
// /api/admin/suppliers), the Calendar/Mail-specific panels, the block
// availability panel.
// (The old "coming soon" catalog preview grid is removed — no marketplace catalog;
// the owner just uploads and it's live.)

'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { HEADER_ACTION_CLS, SectionHeader } from '@/components/admin/SectionHeader';
import { SupplierAddModal } from '@/components/admin/SupplierAddModal';
import { CalendarSupplierPanel } from '@/components/admin/sections/suppliers/CalendarSupplierPanel';
import { useSupplierList, type SupplierListHook } from '@/lib/admin/use-supplier-list';
import {
  useSupplierCatalog, type CatalogEntry, type SupplierCatalogHook,
} from '@/lib/admin/use-supplier-catalog';
import { useSupplierUpload, type SupplierUploadHook } from '@/lib/admin/use-supplier-upload';
import { SupplierList } from '@/components/admin/sections/suppliers/SupplierList';
import { SupplierCard } from '@/components/admin/sections/suppliers/SupplierCard';
import { usePending } from '@/lib/ui/use-pending';

export function SuppliersSection() {
  const list = useSupplierList();
  const catalog = useSupplierCatalog();
  const upload = useSupplierUpload(list);
  const [showAdd, setShowAdd] = useState(false);
  // modalOpen —— when an overwrite confirmation is pending, the modal steps aside
  // (that confirmation renders in the section body).
  const modalOpen = showAdd && upload.pending === null;
  // openAdd —— every open starts from a **clean form**. createdID belongs to one modal
  // session; if it isn't cleared, the ingest form keeps deferring to the previously
  // assembled card and the spec input never reappears — installing a second supplier
  // becomes impossible.
  // reveal —— the catalog card a tile picked: the modal closes and that card opens its connect form.
  // An open clears it: a pick belongs to one modal session, and a later close (Esc, ×) must give
  // focus back to the add button, not jump to the card picked last time.
  const [reveal, setReveal] = useState('');
  const openAdd = useCallback(() => { upload.resetCreated(); setReveal(''); setShowAdd(true); }, [upload]);
  const pick = useCallback((id: string) => { setShowAdd(false); setReveal(id); }, []);
  const t = useTranslations('adminIntegrations.suppliers');
  return (
    <>
      <SectionHeader
        kicker={t('kicker')}
        slug="suppliers"
        action={<AddBtn onOpen={openAdd} />}
      />
      <Intro />
      {/* Don't render the section's cards/list while the modal is open — otherwise
          their supplier-connect-button/supplier-status testids collide with the
          same-named ones in the modal's assembly view (assembly tests use page-level
          selectors). */}
      {/* The modal steps aside when there's a pending question: the overwrite
          confirmation renders in the section body, and the modal on top would block
          it from being answered. A pending question takes priority over the modal. */}
      <SectionBody show={!modalOpen} catalog={catalog} list={list} upload={upload} reveal={reveal} />
      {modalOpen && (
        <SupplierAddModal
          entries={catalog.entries}
          onPick={pick}
          onClose={() => setShowAdd(false)}
          // After assembly, **don't close** the modal: it goes on to render the new
          // supplier's card (credentials + Connect) in the same place. Closing it
          // would leave the owner on a list row that can't connect — SupplierList
          // rows have no Connect action.
          onAssemble={upload.upload}
          assemble={upload.state}
        />
      )}
    </>
  );
}

// SectionBody —— the suppliers section body (built-in cards + configured list +
// panels). Doesn't render at all while the modal is open (avoids testid collisions).
function SectionBody({
  show, catalog, list, upload, reveal,
}: {
  show: boolean;
  catalog: SupplierCatalogHook;
  list: SupplierListHook;
  upload: SupplierUploadHook;
  reveal: string;
}) {
  return show ? (
    <>
      <CatalogCards catalog={catalog} reveal={reveal} />
      <SupplierList hook={list} />
      <OverwriteConfirm hook={upload} />
      {/* The block list + bundle assembler moved to their own Plugins nav group
          (BlocksSection): a block is a unit the owner composes, a supplier is a third
          party they connect to — two subjects, two sections. */}
    </>
  ) : null;
}

// CatalogCards —— one normalized card per built-in supplier (assembled externally);
// the owner fills credentials + Connect right in the card.
function CatalogCards({ catalog, reveal }: { catalog: SupplierCatalogHook; reveal: string }) {
  const t = useTranslations('adminIntegrations.suppliers');
  // The load-error notice is mounted outside the panel, from the first render on, so a failure is
  // announced even when the panel itself never mounts: empty vs. "failed to load" must stay
  // distinguishable (§2 — never fail silently into empty).
  return (
    <>
      <CatalogLoadError show={catalog.loadError} />
      {catalog.entries.length === 0 ? null : (
        <div className="sg-panel mt-8">
          {/* This block of cards used to start right under the intro with no boundary
              from the owner's own uploaded list below — so "built-in" and "what I
              uploaded" read as one thing on the page (UX-79). */}
          <CardGroup heading={t('builtinHeading')} entries={upToCalendars(catalog.entries)} reveal={reveal} />
          {/* When people can book: right after the calendar cards it applies to (the old dedicated
              mail panel was dead, F-C-3, and removed, F-B-1). */}
          <CalendarSupplierPanel calendars={catalog.entries.filter(isCalendar)} />
          {/* The panel's heading closed the list; the rest reopen it under their own heading and
              count, so the two counts add up to the catalog. */}
          <CardGroup heading={t('moreHeading')} entries={afterCalendars(catalog.entries)} reveal={reveal} className="mt-8" />
        </div>
      )}
    </>
  );
}

// CardGroup —— one run of catalog cards under a section head with its own count; no cards, no head.
function CardGroup({ heading, entries, reveal, className = '' }: {
  heading: string; entries: readonly CatalogEntry[]; reveal: string; className?: string;
}) {
  const t = useTranslations('adminIntegrations.suppliers');
  return entries.length === 0 ? null : (
    <>
      <AdminSectionHead className={className} aside={t('builtinCount', { count: String(entries.length) })}>
        {heading}
      </AdminSectionHead>
      {entries.map((entry) => (
        <SupplierCard key={entry.id} entry={entry} collapsed reveal={entry.id === reveal} />
      ))}
    </>
  );
}

const isCalendar = (e: CatalogEntry): boolean => e.seam === 'calendar';
const upToCalendars = (entries: readonly CatalogEntry[]) => byUse(entries).filter((e) => rankOf(e) < 2);
const afterCalendars = (entries: readonly CatalogEntry[]) => byUse(entries).filter((e) => rankOf(e) >= 2);

// byUse —— the cards most owners connect come first: email, then calendar, then the rest in the
// catalog's own order (sort is stable).
const SEAM_RANK: Record<string, number> = { mail: 0, calendar: 1 };
const rankOf = (e: CatalogEntry): number => SEAM_RANK[e.seam] ?? 2;
function byUse(entries: readonly CatalogEntry[]): CatalogEntry[] {
  return [...entries].sort((a, b) => rankOf(a) - rankOf(b));
}

// CatalogLoadError —— the notice shown when the catalog failed to load (§2: empty
// vs. failed-to-load must stay distinguishable).
function CatalogLoadError({ show }: { show: boolean }) {
  const t = useTranslations('adminIntegrations.suppliers');
  // The status region stays in the page; only its text changes, so the failure is announced.
  return (
    <p role="status" className="m-0">
      {show ? (
        <span data-testid="supplier-catalog-error" className="block mt-8 mono text-meta text-(--color-accent)">
          {t('catalogError')}
        </span>
      ) : null}
    </p>
  );
}

function OverwriteConfirm({ hook }: { hook: SupplierUploadHook }) {
  return hook.pending === null
    ? null
    : <OverwriteConfirmBody seam={hook.pending.seam} onConfirm={hook.confirmOverwrite} />;
}

function OverwriteConfirmBody({
  seam, onConfirm,
}: { seam: string; onConfirm: () => Promise<void> }) {
  const t = useTranslations('adminIntegrations.suppliers');
  // Busy until delete-old + create-new settle; a second press is ignored, so a double press never
  // creates two services.
  const pending = usePending();
  return (
    <div className="sg-panel sg-rule is-accent mt-8">
      <p className="sg-7 font-serif text-small text-(--color-ink)">
        {t.rich('overwritePrompt', {
          seam,
          mono: (chunks) => <span className="mono">{chunks}</span>,
        })}
      </p>
      <button
        type="button" {...pending.props(onConfirm)}
        data-testid="supplier-overwrite-confirm"
        className="justify-self-start sm-btn sm-btn-solid sm-btn-sm sm-pending"
      >
        {t('overwrite')}
      </button>
    </div>
  );
}

function AddBtn({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations('adminIntegrations.suppliers');
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="supplier-add-open"
      className={HEADER_ACTION_CLS}
    >
      {t('add')}
    </button>
  );
}

function Intro() {
  const t = useTranslations('adminIntegrations.design.mail');
  return (
    <div className="sg-panel">
      <p className="sg-7 font-serif text-lead text-(--color-ink)">{t('lead')}</p>
      <p className="sg-prose">{t('leadWhy')}</p>
    </div>
  );
}
