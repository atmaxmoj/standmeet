// CalendarSupplierPanel — when people can book: the booking policy, for whichever calendar books.
//
// The connection itself (credentials, connect, disconnect) is each calendar's card in "Ready to
// connect" (CalDAV, Google Calendar). The policy belongs to no single one of them, so the panel sits
// right after the calendar cards under a calendar-neutral heading, and says which calendar is
// connected, or that none is. It holds the booking policy (`CalendarBookingPolicy.tsx`).

'use client';

import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { useCardName } from '@/components/admin/sections/suppliers/SupplierCard';
import { PolicyEditor } from '@/components/admin/sections/suppliers/CalendarBookingPolicy';
import { useConnectedCalendar } from '@/lib/admin/use-connected-calendar';
import { useGCal } from '@/lib/admin/use-gcal';
import type { CatalogEntry } from '@/lib/admin/use-supplier-catalog';

export function CalendarSupplierPanel({ calendars }: { calendars: readonly CatalogEntry[] }) {
  const hook = useGCal();
  const t = useTranslations('adminIntegrations.calendar');
  return (
    <section
      className="sg-panel mt-8"
      data-testid="gcal-supplier-panel"
    >
      <AdminSectionHead aside={<CalendarState calendars={calendars} />}>
        {t('panelHeading')}
      </AdminSectionHead>
      <PolicyEditor hook={hook} />
    </section>
  );
}

function CalendarState({ calendars }: { calendars: readonly CatalogEntry[] }) {
  const hit = useConnectedCalendar(calendars.map((c) => c.id));
  const entry = calendars.find((c) => c.id === hit);
  return hit === null ? null : <Badge entry={entry} />;
}

// Badge —— the connected calendar's name in the card's "connected" tone, or "no calendar connected"
// in muted.
function Badge({ entry }: { entry: CatalogEntry | undefined }) {
  const t = useTranslations('adminIntegrations.calendar');
  return entry === undefined ? (
    <span className="mono text-meta tracking-[0.10em] text-(--color-muted)" data-testid="gcal-status-badge">
      {t('noCalendar')}
    </span>
  ) : <ConnectedBadge entry={entry} />;
}

function ConnectedBadge({ entry }: { entry: CatalogEntry }) {
  const t = useTranslations('adminIntegrations.calendar');
  const name = useCardName(entry);
  return (
    <span className="mono text-meta tracking-[0.10em] text-(--color-acid)" data-testid="gcal-status-badge">
      {t('calendarConnected', { name })}
    </span>
  );
}
