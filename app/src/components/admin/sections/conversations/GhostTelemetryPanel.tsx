// GhostTelemetryPanel —— the per-waypoint ghost-steering funnel above the conversations table.
// Shows, per waypoint the policy has steered toward, how many ghosts were shown vs accepted (Tab)
// and the acceptance rate — the owner's read on which steering nudges land. Hidden until there is
// at least one policy ghost (no empty scaffolding).
//
// Layout: from `lg` the table sits on the content's ten columns — the waypoint takes 3–6, and
// shown, accepted and rate two columns each, their numbers ending on the column's right edge
// (8, 10, 12). Below `lg` it is an ordinary table.

'use client';

import { useTranslations } from 'next-intl';

import { useGhostTelemetryView, pct, type WaypointStat } from '@/lib/admin/use-ghost-telemetry';

const ON_GRID = 'lg:col-span-full lg:grid lg:grid-cols-subgrid';
const NAME = 'text-left py-2 lg:col-span-4';
const NUM = 'text-right py-2 lg:col-span-2 mono text-meta tabular-nums';
const HEAD = 'mono text-meta tracking-[0.14em] uppercase text-(--color-faint) font-normal';

export function GhostTelemetryPanel() {
  const t = useTranslations('adminAccess');
  const { visible, waypoints, totals } = useGhostTelemetryView();
  return visible ? (
    <div
      data-testid="ghost-telemetry-panel"
      className="col-span-full grid grid-cols-subgrid border-b border-(--color-rule) pb-4 mb-6"
    >
      <div className="col-span-full mono text-meta tracking-[0.14em] uppercase text-(--color-muted) mb-2">
        {t('ghostTelemetry.title')}
      </div>
      <table className={`w-full border-collapse ${ON_GRID}`}>
        <caption className="sr-only">{t('ghostTelemetry.title')}</caption>
        <thead className={ON_GRID}>
          <tr className={ON_GRID}>
            <th scope="col" className={`${NAME} ${HEAD}`}>{t('ghostTelemetry.thWaypoint')}</th>
            <th scope="col" className={`${NUM} ${HEAD}`}>{t('ghostTelemetry.thShown')}</th>
            <th scope="col" className={`${NUM} ${HEAD}`}>{t('ghostTelemetry.thAccepted')}</th>
            <th scope="col" className={`${NUM} ${HEAD}`}>{t('ghostTelemetry.thRate')}</th>
          </tr>
        </thead>
        <tbody className={ON_GRID}>
          {waypoints.map((wp) => <WaypointRow key={wp.target_waypoint} wp={wp} />)}
          <TotalsRow shown={totals.shown} accepted={totals.accepted} rate={totals.acceptance_rate} />
        </tbody>
      </table>
    </div>
  ) : null;
}

function WaypointRow({ wp }: { wp: WaypointStat }) {
  return (
    <tr data-testid="ghost-telemetry-row" className={`border-t border-(--color-rule)/50 ${ON_GRID}`}>
      <td className={`${NAME} mono text-meta text-(--color-ink)`}>{wp.target_waypoint}</td>
      <td className={`${NUM} text-(--color-muted)`}>{wp.shown}</td>
      <td className={`${NUM} text-(--color-muted)`}>{wp.accepted}</td>
      <td className={`${NUM} text-(--color-ink)`}>{pct(wp.acceptance_rate)}</td>
    </tr>
  );
}

function TotalsRow({ shown, accepted, rate }: { shown: number; accepted: number; rate: number }) {
  const t = useTranslations('adminAccess');
  return (
    <tr className={`border-t border-(--color-rule) ${ON_GRID}`}>
      <td className={`${NAME} ${HEAD}`}>{t('ghostTelemetry.all')}</td>
      <td className={`${NUM} text-(--color-ink)`}>{shown}</td>
      <td className={`${NUM} text-(--color-ink)`}>{accepted}</td>
      <td className={`${NUM} text-(--color-ink)`}>{pct(rate)}</td>
    </tr>
  );
}
