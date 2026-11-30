// SecuritySection —— /admin/ip-bans. The owner bans source IPs (#58-5). Once banned, the public
// surface (visitor chat / session / access-request) returns 403 for that IP across the board.
// Pairs with the visitor client_ip shown in conversations: spot an abusive IP → copy it here and ban it.

'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { SectionHeader } from '@/components/admin/SectionHeader';
import { ListPane } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import { useIPBans, type IPBansHook, type BanView } from '@/lib/admin/use-ip-bans';
import { totalLabel } from '@/lib/state/create-paged-store';
import { useAction, useActionState } from '@/lib/ui/use-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { ID_INPUT, type IdInputProps } from '@/lib/ui/identifier-input';
import { usePending } from '@/lib/ui/use-pending';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';

export function SecuritySection() {
  const t = useTranslations('adminShell.ipBans');
  const hook = useIPBans();
  useEffectErrorToast(hook.error);
  // The root div is the section's subgrid (columns 3–12); the form's fields and every ban row
  // sit on its tracks: address 3, reason next, the action ending on the last column.
  return (
    <div>
      <SectionHeader
        kicker={t('kickerSecurity')}
        slug="ip-bans"
        count={totalLabel(hook.page.total, String)}
      />
      <Intro />
      <BanForm onBan={hook.banIP} />
      <BansBody hook={hook} />
    </div>
  );
}

const SUB = 'col-span-full grid grid-cols-subgrid';
const SPAN_IP = 'col-span-full sm:col-span-4 lg:col-span-3';
const SPAN_REASON = 'col-span-full sm:col-span-6 lg:col-span-5';
const SPAN_END = 'col-span-full sm:col-span-2 sm:col-start-11 lg:col-start-9 justify-self-start sm:justify-self-end';

const monoTag = (chunks: ReactNode) => <span className="mono text-small text-(--color-ink)">{chunks}</span>;

function Intro() {
  const t = useTranslations('adminShell.ipBans');
  return (
    <p className="font-serif text-body text-(--color-muted) mb-8 lg:col-span-7">
      {t.rich('intro', { mono: monoTag })}
    </p>
  );
}

// BAN_REASON_ID —— the form's reason line; the flagged field lists it in aria-describedby.
const BAN_REASON_ID = 'ban-reason-line';

function BanForm({ onBan }: { onBan: IPBansHook['banIP'] }) {
  const t = useTranslations('adminShell.ipBans');
  const [ip, setIP] = useState('');
  const [reason, setReason] = useState('');
  const [run, busy] = useActionState();
  const pending = usePending(busy);
  const clearForm = useCallback(() => { setIP(''); setReason(''); }, []);
  // Only clear the inputs on success: clearForm runs after onBan resolves and before run's catch
  // — if it throws, the inputs stay so the owner can retry.
  const submit = useCallback(() => run(
    () => onBan({ ip: ip.trim(), reason: reason.trim() }).then(clearForm),
    { key: 'ip-ban', success: t('banned') },
  ), [ip, reason, onBan, run, clearForm, t]);
  // Ban stays pressable (MWG forms): with no address, the line under the form says so and focus
  // goes to the address field.
  const { missing, gate } = useRequiredGate(BAN_REASON_ID);
  const tp = useTranslations('adminIntegrations.required');
  return (
    <div className="grid grid-cols-subgrid items-end gap-y-4 mb-8" data-testid="ban-form">
      <Field span={SPAN_IP} label={t('labelIp')} value={ip} onChange={setIP} placeholder="203.0.113.7" testid="ban-ip" keyboard={ID_INPUT} />
      <Field span={SPAN_REASON} label={t('labelReason')} value={reason} onChange={setReason} placeholder={t('placeholderNote')} testid="ban-reason" />
      <button
        type="button"
        data-testid="ban-submit"
        {...pending.props(() => gate([{ key: 'banIp', testid: 'ban-ip', value: ip }], () => void submit()))}
        className={`${SPAN_END} sm-pending sm-btn sm-btn-solid`}
      >
        {t('banIp')}
      </button>
      <p id={BAN_REASON_ID} className="col-span-full mono text-meta text-(--color-accent)" data-testid="ban-reason-line">
        {missing && tp(missing.key)}
      </p>
    </div>
  );
}

// keyboard —— ID_INPUT for the address (typed exactly); the note keeps autocorrect.
function Field({
  span, label, value, onChange, placeholder, testid, keyboard = {},
}: {
  span: string; label: string; value: string; onChange: (v: string) => void; placeholder: string; testid: string;
  keyboard?: Partial<IdInputProps>;
}) {
  return (
    <label className={`${span} flex flex-col gap-1`}>
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{label}</span>
      <input
        {...keyboard}
        className="sm-field-input min-w-0"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
      />
    </label>
  );
}

// BansBody —— this page's empty state is the single most dangerous-direction sentence in all of
// admin: "No IPs banned. The public surface is open." Printing it on a failed fetch means
// answering the owner's "who did I ban" with "no one, and the door is open."
// The three outcomes are handed to ListPane to sort out (F-N-7).
function BansBody({ hook }: { hook: IPBansHook }) {
  return (
    <ListPane status={hook.status} count={hook.bans.length} empty={<EmptyBans />}>
      <BansList hook={hook} />
      <LoadMore page={hook.page} testid="ip-bans-load-more" />
    </ListPane>
  );
}

function BansList({ hook }: { hook: IPBansHook }) {
  return (
    <ul className={`${SUB} list-none p-0 m-0 border-b border-(--color-rule)`} data-testid="ip-bans-list">
      {hook.bans.map((b) => (
        <li key={b.id} data-testid={`ban-row-${b.ip}`} className={SUB}>
          <BanRow ban={b} hook={hook} />
        </li>
      ))}
    </ul>
  );
}

function EmptyBans() {
  const t = useTranslations('adminShell.ipBans');
  return (
    <p className="font-serif text-body italic text-(--color-muted)" data-testid="ip-bans-list">
      {t('empty')}
    </p>
  );
}

type BanRowProps = { ban: BanView; hook: Pick<IPBansHook, 'banIP' | 'unbanIP'> };

function BanRow({ ban, hook }: BanRowProps) {
  return (
    <div data-row="ip-ban" className={`${SUB} items-baseline gap-y-1 py-3 border-t border-(--color-rule)`}>
      <span className={`${SPAN_IP} mono text-(--color-ink) text-small min-w-0 break-all`}>{ban.ip}</span>
      {ban.reason && (
        <span className={`${SPAN_REASON} font-serif text-small text-(--color-muted)`}>{ban.reason}</span>
      )}
      <UnbanBtn ban={ban} hook={hook} />
    </div>
  );
}

function UnbanBtn({ ban, hook }: BanRowProps) {
  // One-click unban → run wraps it up: failure reports (no longer silent — the owner must know
  // when the unban didn't take). Success toasts with an undo that re-bans the same address and
  // reason (the BundlePanel pattern: act at once, offer the way back instead of asking first).
  const t = useTranslations('adminShell.ipBans');
  const run = useAction();
  const toast = useToast();
  const handle = useCallback(() => {
    const undo = () => void run(() => hook.banIP({ ip: ban.ip, reason: ban.reason }), { key: `ban:${ban.ip}`, success: t('banned') });
    return run(
      () => hook.unbanIP(ban.id).then(() => { toast.success(t('unbanned'), { label: t('undo'), onClick: undo }); }),
      { key: `unban:${ban.id}` },
    );
  }, [hook, ban, run, toast, t]);
  // A second press while the unban runs is ignored; aria-busy + sm-pending show it is running.
  const pending = usePending();
  // The row leaves on success: focus goes to the next row's unban, never <body>.
  const away = useFocusAfterRemove();
  return (
    <button
      type="button" ref={away.ref} data-remove=""
      data-testid={`unban-${ban.ip}`}
      {...pending.props(() => { away.arm(); return handle(); })}
      className={`${SPAN_END} sm-pending sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-accent)`}
    >
      {t('unban')}
    </button>
  );
}
