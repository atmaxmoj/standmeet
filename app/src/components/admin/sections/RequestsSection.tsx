// RequestsSection —— /admin/requests. Notes visitors leave at /<handle>/gate
// land here; the owner filters by open / replied / closed and marks status.

'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';

import { LoadMore } from '@/components/admin/LoadMore';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { totalLabel } from '@/lib/state/create-paged-store';
import { LoadHold, LoadRegion } from '@/components/admin/ListPane';
import { resolveBtnClass } from '@/lib/admin/btn-styles';
import { usePending } from '@/lib/ui/use-pending';
import { Chip } from '@/components/admin/atoms/Chip';
import { DangerConfirm } from '@/components/admin/sections/corpus/DangerConfirm';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import type { AccessRequestView, MailReceipt } from '@/lib/api/admin';
import {
  pickBodyState,
  useRequests,
  type ApproveOutcome,
  type RequestStatusFilter,
  type RequestsHook,
} from '@/lib/admin/use-requests';
import { useOutbound } from '@/lib/admin/use-outbound';
import { DANGER_ACTION_CLASS } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useStamp } from '@/lib/ui/use-stamp';
import { useAction } from '@/lib/ui/use-action';

const FILTERS: RequestStatusFilter[] = ['open', 'replied', 'closed', 'all'];

export function RequestsSection() {
  const t = useTranslations('adminShell.requestWords');
  const hook = useRequests();
  const outbound = useOutbound();
  const canDeliver = outbound.status?.connected ?? false;
  return (
    // One root, not a fragment: the shell makes each of its children a subgrid.
    <div>
      <SectionHeader
        kicker={undefined}
        slug="requests"
        count={requestCount(hook, t)}
      />
      <Intro />
      {/* Whether mail is connected is not known yet: hold the blocks after this one (V7). */}
      <LoadHold status={outbound.statusKind} />
      <DeliveryHint canDeliver={canDeliver} />
      <FilterRow hook={hook} />
      <RequestBody hook={hook} canDeliver={canDeliver} />
    </div>
  );
}

function DeliveryHint({ canDeliver }: { canDeliver: boolean }) {
  return canDeliver ? null : <DeliveryHintText />;
}

// No mail connected: the page cannot send a code for you. It says what still works (reply yourself,
// close) and the one place that changes it. Columns: the words 3–9, the link ending on 12.
function DeliveryHintText() {
  const t = useTranslations('adminShell.requestWords');
  return (
    <div className="col-span-full grid grid-cols-subgrid gap-y-2 border-y border-(--color-rule) py-4 mb-6 lg:items-baseline" data-testid="requests-mail-hint">
      <p className="col-span-full lg:col-span-7 m-0 font-serif text-body text-(--color-ink)">
        {t('mailHint')}
      </p>
      <span className="col-span-full lg:col-span-3 lg:justify-self-end">
        <Link href="/admin/suppliers" className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2">
          <span className="sm-g-next">{t('connectMail')}</span>
        </Link>
      </span>
    </div>
  );
}

function Intro() {
  const t = useTranslations('adminAccess');
  return (
    <p className="font-serif text-body text-(--color-muted) mb-6 lg:col-span-7">
      {t('requests.lead')}
    </p>
  );
}

// The filters use plain words for the three states a request can be in.
function FilterRow({ hook }: { hook: RequestsHook }) {
  const t = useTranslations('adminShell.requestWords');
  return (
    <div className="flex items-center gap-2 mb-6 flex-wrap" data-testid="requests-filters">
      {FILTERS.map((f) => (
        <Chip key={f} active={hook.filter === f} onClick={() => hook.setFilter(f)}>
          {t(`filter.${f}`)}
        </Chip>
      ))}
    </div>
  );
}

function RequestBody({ hook, canDeliver }: { hook: RequestsHook; canDeliver: boolean }) {
  // One LoadRegion at one position for loading and error: the failure is announced in place.
  const map = {
    loading: <LoadRegion><ListSkeleton count={4} /></LoadRegion>,
    error: <LoadRegion><ErrorBlock message={hook.error ?? ''} /></LoadRegion>,
    empty: <EmptyState filter={hook.filter} />,
    list: <RequestList hook={hook} canDeliver={canDeliver} />,
  } as const;
  return map[pickBodyState(hook)];
}

type Translator = ReturnType<typeof useTranslations<'adminShell.requestWords'>>;

// requestCount —— the server's total for the chosen filter (the list is paged), said with the
// filter's own word: "1 waiting", "3 in all".
function requestCount(hook: RequestsHook, t: Translator): string {
  return totalLabel(hook.page.total, (n) => t(`count.${hook.filter}`, { n }));
}

function ErrorBlock({ message }: { message: string }) {
  return (
    <p className="mono text-meta text-(--color-accent) mt-8" data-testid="requests-error">
      {message}
    </p>
  );
}

// One sentence per filter: an empty list says which kind is empty and what fills it.
function EmptyState({ filter }: { filter: RequestStatusFilter }) {
  const t = useTranslations('adminShell.requestWords');
  return (
    <p className="font-serif text-body italic text-(--color-muted) mt-8 lg:col-span-7">
      {t(`empty.${filter}`)}
    </p>
  );
}

function RequestList({ hook, canDeliver }: { hook: RequestsHook; canDeliver: boolean }) {
  return (
    <>
      <ul className="col-span-full grid grid-cols-subgrid" data-testid="requests-list">
        {hook.rows.map((r) => (
          <li key={r.id} data-row="request" data-testid={`request-row-${r.id}`} className="col-span-full grid grid-cols-subgrid">
            <RequestCard req={r} hook={hook} canDeliver={canDeliver} />
          </li>
        ))}
      </ul>
      <LoadMore page={hook.page} testid="requests-load-more" />
    </>
  );
}

function RequestCard({
  req, hook, canDeliver,
}: { req: AccessRequestView; hook: RequestsHook; canDeliver: boolean }) {
  const [outcome, setOutcome] = useState<ApproveOutcome | null>(null);
  return (
    // One request is one row under a rule. Columns: who 3–5, what they wrote 6–10, its state
    // ending on 12; the actions start back on column 3.
    <article className="col-span-full grid grid-cols-subgrid gap-y-3 border-t border-(--color-rule) py-5">
      <RequestHead req={req} />
      <div className="col-span-full">
        <RequestActions
          req={req} hook={hook} canDeliver={canDeliver} onApproved={setOutcome}
        />
        <ApproveOutcomeView outcome={outcome} />
      </div>
    </article>
  );
}

// The outcome region is always in the page (a live region mounted with its text is not read
// reliably); only what is inside it changes.
function ApproveOutcomeView({ outcome }: { outcome: ApproveOutcome | null }) {
  return (
    <p role="status" className="m-0">
      {outcome === null ? null : <ApproveOutcomeLine outcome={outcome} />}
    </p>
  );
}

function IssuedLine({ code }: { code: string | undefined }) {
  const t = useTranslations('adminShell.requestWords');
  return (
    <span className="block font-serif text-small text-(--color-acid) mt-3" data-testid="approve-issued-code">
      {t('issued', { code: code ?? '' })}
    </span>
  );
}

function ApproveOutcomeLine({ outcome }: { outcome: ApproveOutcome }) {
  return outcome.ok
    ? <IssuedLine code={outcome.code} />
    : (
      <span className="block mono text-meta text-(--color-accent) mt-3" data-testid="approve-error">
        {outcome.error}
      </span>
    );
}

function RequestHead({ req }: { req: AccessRequestView }) {
  const look = useStatusLook(req.status);
  const stamp = useStamp();
  return (
    <>
      <div className="col-span-full lg:col-span-3 flex flex-col items-start gap-1 min-w-0">
        <div className="font-serif text-(--color-ink) text-lead font-medium">
          {req.name}
          {req.org !== '' && (
            <span className="mono text-(--color-muted) text-meta ml-2">@ {req.org}</span>
          )}
        </div>
        <a
          href={`mailto:${req.email}`}
          className="sm-hit inline-flex items-center max-w-full mono text-meta tracking-[0.04em] text-(--color-ink)"
        >
          <span className="min-w-0 truncate border-b border-(--color-ink)/40 hover:border-(--color-ink)">{req.email}</span>
        </a>
      </div>
      <blockquote className="col-span-full lg:col-span-5 font-serif italic text-(--color-ink) text-body m-0">
        &ldquo;{req.message}&rdquo;
      </blockquote>
      <div className={`col-span-full lg:col-span-2 lg:justify-self-end lg:text-right mono text-meta tracking-[0.12em] uppercase ${look.tone}`}>
        {look.word} · {stamp.day(req.created_at)}
        <MailState mail={req.mail} />
      </div>
    </>
  );
}

// Each request state has its own word (the filter's word) and tone: waiting (needs you), answered,
// closed. An unknown state shows as it is.
const STATUS_TONE: Record<string, string> = {
  open: 'text-(--color-ink)', replied: 'text-(--color-acid)', closed: 'text-(--color-faint)',
};

function useStatusLook(status: string): { word: string; tone: string } {
  const t = useTranslations('adminShell.requestWords.filter');
  const tone = STATUS_TONE[status];
  return tone === undefined ? { word: status, tone: 'text-(--color-faint)' } : { word: t(status), tone };
}

// MailState —— the approval mail's state: sending until its job is done, then sent or failed.
// "sent" appears only once the provider accepted it; absent before approval.
function MailState({ mail }: { mail: MailReceipt | undefined }) {
  return mail === undefined ? null : <MailStateChip state={mail.state} />;
}

function MailStateChip({ state }: { state: MailReceipt['state'] }) {
  const t = useTranslations('adminAccess');
  const w = useTranslations('adminShell.requestWords');
  const label = {
    sending: t('requests.mail.sending'),
    sent: t('requests.mail.sent'),
    failed: w('mailFailed'),
  }[state];
  return (
    <span
      data-testid="request-mail-state" data-state={state}
      className={state === 'failed' ? 'text-(--color-accent)' : undefined}
    >
      {' · '}{label}
    </span>
  );
}

interface ActionsProps {
  req: AccessRequestView;
  hook: RequestsHook;
  canDeliver: boolean;
  onApproved: (o: ApproveOutcome) => void;
}

// A closed request has no action: the line under it says it is closed.
function RequestActions(props: ActionsProps) {
  const closed = props.req.status === 'closed';
  return closed ? <ClosedLine /> : <ActiveActions {...props} />;
}

function ClosedLine() {
  const t = useTranslations('adminShell.requestWords');
  return <p className="m-0 font-serif text-small text-(--color-faint)">{t('closedLine')}</p>;
}

// Three actions, in the order a newcomer tries them: send a code (needs mail), reply from your own
// mail, close.
function ActiveActions({ req, hook, canDeliver, onApproved }: ActionsProps) {
  const t = useTranslations('adminAccess.codeNames');
  const w = useTranslations('adminShell.requestWords');
  const run = useAction();
  const [asking, setAsking] = useState(false);
  // decline is a status change → both success/failure end with a toast (failure is no longer
  // silent: the owner must know when the mark didn't take). A closed request has no way back on
  // this screen, so "close" asks first.
  // Closed, the request leaves the open set: focus goes to the next request's close (focus-after-remove).
  const away = useFocusAfterRemove();
  const onDecline = () => {
    away.arm(true);
    return run(() => hook.mark(req.id, 'closed'), { success: w('closedToast') }).then(() => setAsking(false));
  };
  return (
    <div className="flex items-center gap-x-6 gap-y-2 flex-wrap" data-testid={`request-approve-${req.id}`}>
      <ApproveControl id={req.id} hook={hook} canDeliver={canDeliver} onApproved={onApproved} />
      <a href={`mailto:${req.email}`} className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) hover:underline underline-offset-4">
        {w('replyInMail')}
      </a>
      <button type="button" ref={away.ref} data-remove="" onClick={() => setAsking(true)} aria-label={t('requestCloseAria', { name: req.name })} className={DANGER_ACTION_CLASS}>
        {t('requestClose')}
      </button>
      {asking && (
        <DangerConfirm
          title={t('requestCloseTitle', { name: req.name })}
          body={w('closeBody')}
          confirmLabel={w('closeConfirm')} testId={`request-close-confirm-${req.id}`}
          onConfirm={onDecline} onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

function ApproveControl({
  id, hook, canDeliver, onApproved,
}: { id: string; hook: RequestsHook; canDeliver: boolean; onApproved: (o: ApproveOutcome) => void }) {
  const t = useTranslations('adminShell.requestWords');
  return canDeliver
    ? <SendCodeButton id={id} hook={hook} onApproved={onApproved} />
    : (
      // The control that can't work yet, and right beside it the one that makes it work.
      <span className="inline-flex items-center gap-3">
        <span className="mono text-meta tracking-[0.10em] uppercase text-(--color-faint)">
          {t('sendCode')}
        </span>
        <Link href="/admin/suppliers" className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2">
          <span className="sm-g-next">{t('connectMailToSend')}</span>
        </Link>
      </span>
    );
}

// SendCodeButton —— sending issues a code and mails it, which takes a moment: aria-busy + sm-pending
// show it is running, and a repeat press while it runs is ignored (no second code).
function SendCodeButton({
  id, hook, onApproved,
}: { id: string; hook: RequestsHook; onApproved: (o: ApproveOutcome) => void }) {
  const pending = usePending();
  const t = useTranslations('adminShell.requestWords');
  return (
    <button
      type="button" {...pending.props(() => runApprove(hook, id, onApproved))}
      className={`sm-hit sm-pending ${resolveBtnClass('solid', 'sm')}`}
    >
      {t('sendCode')}
    </button>
  );
}

async function runApprove(
  hook: RequestsHook, id: string, onApproved: (o: ApproveOutcome) => void,
): Promise<void> {
  onApproved(await hook.approve(id));
}

