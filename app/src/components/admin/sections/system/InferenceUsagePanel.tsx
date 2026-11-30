// InferenceUsagePanel — #106 billing: owner's last-7-days LLM usage table
// (by day x model) + totals. Only owner-key calls count (BYOAI visitors pay their
// own way and aren't counted). Data via GET /api/admin/inference-usage.

'use client';

import { useFormatter, useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { Sparkline } from '@/components/admin/atoms/Sparkline';
import { ListPane } from '@/components/admin/ListPane';
import { useStamp } from '@/lib/ui/use-stamp';
import {
  totalCells, usageSeries, useInferenceUsage,
  type UsageRow, type UsageSeries, type UsageTotal,
} from '@/lib/admin/use-inference-usage';

const SUB = 'col-span-full grid grid-cols-subgrid';
// The table's columns in whole page tracks: 10 at `lg`, 12 from 640, 6 on a phone (two lines).
const COL = {
  date: 'col-span-2 sm:col-span-3 lg:col-span-2',
  model: 'col-span-4 sm:col-span-3',
  calls: 'col-span-2 lg:col-span-1',
  tokens: 'col-span-2',
};

export function InferenceUsagePanel() {
  const t = useTranslations('adminShell.inferenceUsage');
  const usage = useInferenceUsage();
  return (
    <div className={`${SUB} mb-12`} data-testid="inference-usage-panel">
      <AdminSectionHead className="col-span-full mb-4">{t('title')}</AdminSectionHead>
      <UsageTotals total={usage.total} />
      {/* The three states go through ListPane (F-L-53): still fetching → skeleton;
          fetch failed → say so; fetched and empty → only then say "no calls in the
          last 7 days". That's a claim about the world, and it's only earned once we
          actually know it. */}
      <ListPane
        status={usage.status}
        count={usage.rows.length}
        empty={
          <p className="col-span-full mono text-meta text-(--color-faint) mt-2" data-testid="inference-usage-empty">
            {t('empty')}
          </p>
        }
      >
        {/* One line per model (F: owner asked for a per-model line chart) — a sparkline of
            daily token usage per model. Overlaid lines would be muddy in this palette, so
            each model gets its own line. The table below keeps the exact per-day numbers. */}
        <UsageChart series={usageSeries(usage.rows)} />
        <table className={`${SUB} mono text-meta mt-4`} data-testid="inference-usage-table">
          <caption className="sr-only">{t('title')}</caption>
          <thead className={`${SUB} text-(--color-faint)`}>
            <tr className={`${SUB} py-1`}>
              <th scope="col" className={`${COL.date} font-normal text-left`}>{t('colDate')}</th>
              <th scope="col" className={`${COL.model} font-normal text-left`}>{t('colModel')}</th>
              <th scope="col" className={`${COL.calls} font-normal text-right`}>{t('colCalls')}</th>
              <th scope="col" className={`${COL.tokens} font-normal text-right`}>{t('colIn')}</th>
              <th scope="col" className={`${COL.tokens} font-normal text-right`}>{t('colOut')}</th>
            </tr>
          </thead>
          <tbody className={SUB}>
            {usage.rows.map((r) => (
              <UsageRowLine key={`${r.date}-${r.model}`} row={r} />
            ))}
          </tbody>
        </table>
      </ListPane>
    </div>
  );
}

// total === null means not fetched yet. All three numbers become `—` together:
// **reporting a zero would assert this instance has never spent a cent**, and at
// that moment it doesn't actually know (F-L-53). Same convention as the dashboard's
// four big numbers.
function UsageTotals({ total }: { total: UsageTotal | null }) {
  const t = useTranslations('adminShell.inferenceUsage');
  const cells = totalCells(total, { calls: t('colCalls'), in: t('colIn'), out: t('colOut') });
  return (
    <div className={`${SUB} mono text-small`} data-testid="inference-usage-total">
      {cells.map((c) => (
        <span key={c.label} className="col-span-2 flex flex-col gap-1">
          {c.value} <span className="text-(--color-faint) text-meta">{c.label}</span>
        </span>
      ))}
    </div>
  );
}

// UsageChart — one sparkline per model (x = the 7 days, y = tokens/day). "每个 model 一道."
function UsageChart({ series }: { series: UsageSeries[] }) {
  return (
    <div className="col-span-full flex flex-col gap-3 mt-4" data-testid="inference-usage-chart">
      {series.map((s) => (
        <UsageSeriesRow key={s.model} model={s.model} values={s.values} labels={s.labels} />
      ))}
    </div>
  );
}

function UsageSeriesRow(
  { model, values, labels }: { model: string; values: number[]; labels: string[] },
) {
  const stamp = useStamp();
  return (
    <div data-testid={`usage-series-${model}`}>
      <div className="mono text-meta text-(--color-muted) mb-1">{model}</div>
      <Sparkline data={values} labels={labels.map(stamp.day)} label={model} />
    </div>
  );
}

// The day and the counts in the page's locale (P-i18n): a bare day reads as a calendar day.
function UsageRowLine({ row }: { row: UsageRow }) {
  const stamp = useStamp();
  const format = useFormatter();
  return (
    <tr className={`${SUB} py-1 border-t border-(--color-rule)/50`}>
      <td className={COL.date}>{stamp.day(row.date)}</td>
      <td className={`${COL.model} min-w-0 truncate`}>{row.model}</td>
      <td className={`${COL.calls} text-right`}>{format.number(row.calls)}</td>
      <td className={`${COL.tokens} text-right`}>{format.number(row.input_tokens)}</td>
      <td className={`${COL.tokens} text-right`}>{format.number(row.output_tokens)}</td>
    </tr>
  );
}
