// WebhooksSection —— /admin/webhooks. Where the owner's changes are announced to other sites: an
// endpoint list, a create form (URL + event types), the signing secret shown once, and the open
// endpoint's delivery log with send-test and re-deliver (docs/design/event-bus-outbox-webhooks.md,
// *Webhook endpoints*). Every display decision is made in use-webhooks; this file places strings.
//
// Layout: the root is the section's subgrid (columns 3–12). The form is name 2 tracks + control 5;
// an endpoint and a delivery are subgrid rows under a hairline, each field on whole tracks, so the
// same field starts on the same column line in every row. No boxes around text.

'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane, LoadHold } from '@/components/admin/ListPane';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { Toggle } from '@/components/atoms/Toggle';
import {
  useWebhooks, webhooksStore, deliveryRowView, endpointRowView, groupEventTypes, toggleType,
  type Delivery, type Endpoint, type EventType,
} from '@/lib/admin/use-webhooks';
import type { ResourceStatus } from '@/lib/state/status';
import { useEffectErrorToast } from '@/lib/ui/toast';
import { useAction, useActionState } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';
import { useStamp } from '@/lib/ui/use-stamp';

const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';
const SUB = 'col-span-full grid grid-cols-subgrid';
const LIST = `${SUB} list-none p-0 m-0 border-b border-(--color-rule)`;
const EMPTY = 'col-span-full text-(--color-muted) font-serif text-body';
const CELL = 'mono text-meta min-w-0';
// An endpoint's actions: one per two tracks (three on a phone), each box starting on a column line.
const ACT = 'col-span-3 sm:col-span-2 justify-self-start';
const SMALL_BTN = `sm-pending sm-btn sm-btn-outline sm-btn-sm sm-hit ${ACT}`;
// Only a failing endpoint is an error, so only it takes the accent.
const STATUS_TONE: Record<string, string> = {
  on: 'text-(--color-muted)', failing: 'text-(--color-accent)', off: 'text-(--color-muted)',
};

export function WebhooksSection() {
  const t = useTranslations('adminShell.webhooks');
  const hook = useWebhooks();
  useEffectErrorToast(hook.error);
  return (
    <div>
      <SectionHeader kicker={t('kicker')} slug="webhooks" />
      <p className="font-serif text-body text-(--color-muted) mb-8 lg:col-span-7">{t('intro')}</p>
      <CreateForm types={hook.types} typesStatus={hook.typesStatus} />
      {hook.secret !== null && <SecretReveal secret={hook.secret} />}
      {/* The heading's own top margin (16) is fixed by its class; the blocks above carry the rest. */}
      <AdminSectionHead className="mb-4">{t('endpointsHeading')}</AdminSectionHead>
      <ListPane
        status={hook.endpoints.status}
        count={hook.endpoints.data.length}
        empty={<p className={EMPTY}>{t('empty')}</p>}
      >
        <ul className={LIST}>
          {hook.endpoints.data.map((e) => <EndpointRow key={e.id} endpoint={e} />)}
        </ul>
      </ListPane>
      {hook.open !== null && <DeliveryLog deliveries={hook.deliveries} />}
    </div>
  );
}

// groupLabel —— a group's plain name (webhooks.groups.<prefix>); a prefix with no name shows as is.
function groupLabel(t: ReturnType<typeof useTranslations>, prefix: string): string {
  return t.has(`groups.${prefix}`) ? t(`groups.${prefix}`) : prefix;
}

// URL_REASON_ID —— the create form's reason line; an empty-URL press lists it on the URL field.
const URL_REASON_ID = 'webhook-url-reason';

function CreateForm({ types, typesStatus }: { types: EventType[]; typesStatus: ResourceStatus }) {
  const t = useTranslations('adminShell.webhooks');
  const [run, busy] = useActionState();
  const pending = usePending(busy);
  const [url, setURL] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const { missing, gate } = useRequiredGate(URL_REASON_ID);
  // The typed URL clears only after the create succeeds: run() swallows a refusal, so the
  // clearing sits after the await, inside the action.
  const create = useCallback(() => void run(async () => {
    await webhooksStore.getState().create(url.trim(), picked);
    setURL('');
    setPicked([]);
  }, { key: 'webhook-create' }), [run, url, picked]);
  // The button stays enabled: a press with no URL says why, flags the field and focuses it.
  const submit = () => gate([{ key: 'urlRequired', testid: 'webhook-url', value: url }], create);
  return (
    <div className="grid grid-cols-subgrid gap-y-6 mb-8">
      <label className={`${SUB} items-baseline gap-y-1`}>
        <span className={`${LABEL} col-span-full lg:col-span-2`}>{t('url')}</span>
        <input
          data-testid="webhook-url" className="sm-field-input col-span-full lg:col-span-5" type="url" value={url}
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          placeholder="https://example.com/hooks/standmeet" onChange={(e) => setURL(e.target.value)}
        />
      </label>
      {/* A div, not a fieldset: a fieldset does not pass grid tracks down, so each row's name and
          description were laid on top of each other. */}
      <div role="group" aria-labelledby="webhook-event-types-label" className={`${SUB} gap-y-2 min-w-0`}>
        <div id="webhook-event-types-label" className={`${LABEL} col-span-full mb-2`}>{t('eventTypes')}</div>
        {/* The event list (fifty-odd types) scrolls in its own box, so "create" and the endpoints
            stay within reach instead of two screens below. */}
        <div className={`${SUB} gap-y-2 min-w-0 sm-scroll-box`} data-testid="webhook-event-list">
        {groupEventTypes(types).map((g) => (
          <div key={g.prefix} role="group" aria-labelledby={`webhook-group-${g.prefix}`} data-testid="webhook-event-group" data-group={g.prefix} className={`${SUB} gap-y-1 mt-2 min-w-0`}>
            <div id={`webhook-group-${g.prefix}`} className="col-span-full font-serif text-small text-(--color-ink) border-b border-(--color-rule) pb-1">{groupLabel(t, g.prefix)}</div>
            {g.types.map((ty) => (
              // The box comes first, then the name (a checkbox reads box-then-label); the
              // description takes the next five tracks.
              // The label holds only the box and the name, so the description is not part of the
              // checkbox's accessible name; the box points at it with aria-describedby instead.
              <div key={ty.type} className={`${SUB} items-baseline gap-y-1`}>
                <label className="sm-hit col-span-full sm:col-span-5 lg:col-span-3 inline-flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox" data-testid="webhook-event-type" data-type={ty.type}
                    checked={picked.includes(ty.type)} aria-describedby={`webhook-type-desc-${ty.type}`}
                    onChange={(e) => setPicked((p) => toggleType(p, ty.type, e.target.checked))}
                  />
                  <span className="mono text-meta text-(--color-ink) min-w-0 break-all">{ty.type}</span>
                </label>
                <span id={`webhook-type-desc-${ty.type}`} className="col-span-full sm:col-span-7 lg:col-span-5 font-serif text-small text-(--color-muted)">{ty.description}</span>
              </div>
            ))}
          </div>
        ))}
        </div>
        {/* The list loads late: the button and the endpoints wait under it, never pushed down. */}
        <LoadHold status={typesStatus} />
      </div>
      <button type="button" data-testid="webhook-create" {...pending.props(submit)} className="sm-pending sm-btn sm-btn-solid sm-btn-sm sm-hit col-span-full justify-self-start">
        {t('create')}
      </button>
      <URLReasonLine reason={missing} />
    </div>
  );
}

// URLReasonLine —— why a create press did nothing. Always mounted and not live: the flagged field
// lists its id in aria-describedby, so focus moving into it reads the reason once.
function URLReasonLine({ reason }: { reason: Required | null }) {
  const t = useTranslations('adminShell.webhooks');
  return (
    <p id={URL_REASON_ID} data-testid="webhook-url-reason" className="col-span-full mono text-meta text-(--color-accent)">
      {reason === null ? null : t(reason.key)}
    </p>
  );
}

function SecretReveal({ secret }: { secret: string }) {
  const t = useTranslations('adminShell.webhooks');
  return (
    <div className="grid grid-cols-subgrid gap-y-2 mb-8 pt-4 border-t border-(--color-ink)">
      <div className={`${LABEL} col-span-full`}>{t('secretLabel')}</div>
      <code data-testid="webhook-secret" className="col-span-full mono text-small text-(--color-ink) break-all block">{secret}</code>
      <p className="col-span-full lg:col-span-7 font-serif italic text-(--color-muted) text-small">{t('secretOnce')}</p>
    </div>
  );
}

function EndpointRow({ endpoint }: { endpoint: Endpoint }) {
  const t = useTranslations('adminShell.webhooks');
  const run = useAction();
  const v = endpointRowView(endpoint, useStamp());
  const s = webhooksStore.getState;
  return (
    <li data-row="webhook"data-testid="webhook-row" data-endpoint-id={v.id} data-status={v.status} className={`${SUB} items-baseline gap-y-2 py-4 border-t border-(--color-rule) first:border-t-0`}>
      <span id={`webhook-url-${v.id}`} className="col-span-full lg:col-span-6 mono text-small text-(--color-ink) break-all min-w-0">{v.url}</span>
      {/* The switch sits on the URL row, next to its state word; aria-checked carries on/off. The
          word stays readable: it also says "failing", which the switch cannot. */}
      <span className="col-span-full sm:col-span-4 lg:col-span-2 inline-flex items-center gap-2">
        <Toggle
          on={endpoint.enabled} labelledBy={`webhook-url-${v.id}`} testid="webhook-toggle"
          onToggle={() => run(() => s().setEnabled(v.id, !endpoint.enabled), { key: `webhook-toggle:${v.id}` })}
        />
        <span className={`${CELL} ${STATUS_TONE[v.status]}`}>{t(`status.${v.status}`)}</span>
      </span>
      {v.reason !== '' && <span className="col-span-full sm:col-span-8 lg:col-span-2 font-serif text-small italic text-(--color-muted)">{v.reason}</span>}
      <div className={`${CELL} col-span-full text-(--color-muted)`}>{v.types}</div>
      <EndpointActions id={v.id} url={v.url} />
    </li>
  );
}

// EndpointActions —— the row's actions, on their own row under the URL row.
function EndpointActions({ id, url }: { id: string; url: string }) {
  const t = useTranslations('adminShell.webhooks');
  const run = useAction();
  const s = webhooksStore.getState;
  const opening = usePending();
  const testing = usePending();
  return (
    <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-2">
      <button
        type="button" data-testid="webhook-open" className={SMALL_BTN}
        id={`webhook-open-${id}`} aria-labelledby={`webhook-open-${id} webhook-url-${id}`}
        {...opening.props(() => run(() => s().openLog(id)))}
      >
        {t('open')}
      </button>
      <button
        type="button" data-testid="webhook-send-test" className={SMALL_BTN}
        id={`webhook-test-${id}`} aria-labelledby={`webhook-test-${id} webhook-url-${id}`}
        {...testing.props(() => run(() => s().sendTest(id), { key: `webhook-test:${id}`, success: t('testQueued') }))}
      >
        {t('sendTest')}
      </button>
      {/* Rotating ends the old secret (the receiving site stops verifying until it gets the new
          one) and deleting has no trash: both ask in place first. */}
      <ConfirmDelete
        label={t('rotate')} name={url} testId="webhook-rotate" className={ACT}
        onConfirm={() => run(() => s().rotate(id))}
      />
      <ConfirmDelete
        label={t('delete')} name={url} testId="webhook-delete" className={ACT}
        onConfirm={() => run(() => s().remove(id))}
      />
    </div>
  );
}

function DeliveryLog({ deliveries }: { deliveries: { status: ResourceStatus; data: Delivery[] } }) {
  const t = useTranslations('adminShell.webhooks');
  const run = useAction();
  const pending = usePending();
  return (
    <div data-testid="webhook-log" className="grid grid-cols-subgrid mt-12">
      {/* The re-deliver button sits at the right end of the heading's rule (`aside`), so the rule
          runs the full width and the button ends on the last column. */}
      <AdminSectionHead
        className="col-span-full mb-4"
        aside={
          <button
            type="button" data-testid="webhook-redeliver-all" className="sm-pending sm-btn sm-btn-outline sm-btn-sm"
            {...pending.props(() => run(() => webhooksStore.getState().redeliverAll(), { key: 'webhook-redeliver-all', success: t('redelivered') }))}
          >
            {t('redeliverAll')}
          </button>
        }
      >
        {t('logHeading')}
      </AdminSectionHead>
      <ListPane
        status={deliveries.status}
        count={deliveries.data.length}
        empty={<p className={EMPTY}>{t('logEmpty')}</p>}
      >
        <DeliveryRows deliveries={deliveries.data} />
      </ListPane>
    </div>
  );
}

function DeliveryRows({ deliveries }: { deliveries: Delivery[] }) {
  const t = useTranslations('adminShell.webhooks');
  const stamp = useStamp();
  return (
    <ul className={LIST}>
      {deliveries.map((d) => {
        const v = deliveryRowView(d, stamp);
        return (
          <li key={v.key} data-testid="webhook-delivery" data-job-id={v.key} data-state={v.state} data-attempt={v.attempt} className={`${SUB} items-baseline gap-y-1 py-2 border-t border-(--color-rule) first:border-t-0`}>
            <span className={`${CELL} col-span-2 sm:col-span-1 truncate text-(--color-faint)`}>#{v.key}</span>
            <span className={`${CELL} col-span-4 sm:col-span-5 lg:col-span-3 truncate text-(--color-ink)`}>{v.event}</span>
            <span className={`${CELL} col-span-2 text-(--color-muted)`}>{v.state}</span>
            <span className={`${CELL} col-span-2 sm:col-span-1 text-(--color-muted)`}>{t('attemptN', { n: v.attempt })}</span>
            <span className={`${CELL} col-span-2 text-(--color-muted)`}>{v.when}</span>
            <span data-testid="webhook-delivery-job" className={`${CELL} col-span-full sm:col-span-1 sm:justify-self-end`}>
              <Link href={v.jobHref} aria-label={`${t('openJob')}: ${v.event} #${v.key}`} className="sm-hit inline-flex items-center text-(--color-muted) hover:text-(--color-ink) underline underline-offset-4 hover:decoration-2">
                {t('openJob')}
              </Link>
            </span>
            {v.lastError !== '' && <span className={`${CELL} col-span-full text-(--color-accent) break-words`}>{v.lastError}</span>}
          </li>
        );
      })}
    </ul>
  );
}
