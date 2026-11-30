// NoCodeDoor —— "people with no code": can they ask right now, why, the link, a way to try it as a
// visitor, what happens when the allowance runs out, and the one control that opens or closes the
// door.
//
// It reads the same facts the "today" page reads (use-admin-dashboard: publicChat, publicCount), so
// the two screens can never disagree. A fact the instance does not report (how much allowance is
// left, a daily limit) is left out rather than shown as an invented number.
//
// Columns (content tracks 3–12): label 3–4, the verdict and why 5–9, the controls ending on 12; the
// facts below are three columns each.

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { LoadSlot } from '@/components/admin/ListPane';
import { useAdminDashboard, type DashboardStats } from '@/lib/admin/use-admin-dashboard';

type DoorState = 'open' | 'spent' | 'closed';

const DOOR_STATE: Record<string, DoorState> = { true: 'open', spent: 'spent' };

// `key` picks the state's words in adminAccess.noCodeDoor (verdict…, control…, why…).
const LOOK: Record<DoorState, { key: string; tone: string; href: string }> = {
  open: { key: 'Open', tone: 'text-(--color-acid)', href: '/admin/roles' },
  spent: { key: 'Spent', tone: 'text-(--color-amber)', href: '/admin/providers' },
  closed: { key: 'Closed', tone: 'text-(--color-amber)', href: '/admin/providers' },
};

const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';

// The address the owner is looking at is the address visitors use.
function useOrigin(): string {
  const [origin, setOrigin] = useState('');
  useEffect(() => { setOrigin(window.location.origin); }, []);
  return origin;
}

export function NoCodeDoor() {
  const { stats, loading, error } = useAdminDashboard();
  // While the facts load, the door keeps its place (LoadSlot): the coded door and the list after it
  // wait, so the door never lands above them and pushes them down. A failed load says so there.
  return stats === null ? <LoadSlot pending={loading} failed={error !== null} /> : <Door stats={stats} />;
}

function Door({ stats }: { stats: DashboardStats }) {
  const state = DOOR_STATE[stats.publicChat] ?? 'closed';
  const look = LOOK[state];
  const origin = useOrigin();
  const t = useTranslations('adminAccess.noCodeDoor');
  return (
    // Same order on every width: the open door first, then the coded one. No rule above: it is the
    // first block under the section header, whose rule already sits there.
    <section className="col-span-full grid grid-cols-subgrid gap-y-4 py-6 mb-8" data-testid="no-code-door" data-state={state}>
      <h2 className={`col-span-full lg:col-span-2 m-0 ${LABEL}`}>{t('title')}</h2>
      <div className="col-span-full lg:col-span-5 flex flex-col gap-2">
        <div className={`font-serif text-title ${look.tone}`}>{t(`verdict${look.key}`)}</div>
        <p className="font-serif text-body text-(--color-muted) m-0">{t(`why${look.key}`, { n: stats.publicCount })}</p>
      </div>
      <div className="col-span-full lg:col-span-3 lg:justify-self-end flex flex-col items-start lg:items-end gap-3">
        <Link href={look.href} className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2">
          {t(`control${look.key}`)}
        </Link>
        <a href="/" target="_blank" rel="noreferrer" className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) hover:underline underline-offset-4">
          <span className="sm-g-out">{t('askAsVisitor')}</span>
        </a>
      </div>
      <dl className="col-span-full grid grid-cols-subgrid gap-y-3 m-0 pt-2">
        <div className="col-span-full sm:col-span-6 lg:col-span-3 flex flex-col gap-1">
          <dt className={LABEL}>{t('link')}</dt>
          <dd className="m-0 font-serif text-small text-(--color-ink)">{origin}</dd>
        </div>
        <RunsOut show={state === 'open'} />
      </dl>
    </section>
  );
}

// RunsOut —— what happens when the allowance runs out. Said only while people with no code can
// ask; closed or spent, the verdict above already says it. The dashboard does not report whether
// visitors may bring their own key, so the row does not promise it.
function RunsOut({ show }: { show: boolean }) {
  const t = useTranslations('adminAccess.noCodeDoor');
  return show ? (
    <div className="col-span-full sm:col-span-6 lg:col-span-7 flex flex-col gap-1">
      <dt className={LABEL}>{t('runsOut')}</dt>
      <dd className="m-0 font-serif text-small text-(--color-ink)">{t('runsOutText')}</dd>
    </div>
  ) : null;
}
