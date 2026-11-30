// SessionsPanel —— /admin/system: every place the owner is currently signed in.
// Shows each active session's device, IP and age, marks the current one, and lets
// the owner revoke any other from here (the per-session counterpart to sign-out).
// Revoking the current session goes through the normal signOut() flow.
//
// Modeled on the session card in the youteacher auth UI (device row + current
// badge + per-session revoke), ported to this product's panel + ListPane idiom.

'use client';

import { useTranslations } from 'next-intl';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane } from '@/components/admin/ListPane';
import { signOut } from '@/lib/admin/sign-out';
import { useSessions, useDeviceLabel, type SessionRow } from '@/lib/admin/use-sessions';
import { useStamp } from '@/lib/ui/use-stamp';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

const SUB = 'col-span-full grid grid-cols-subgrid';
// A session row on the page's tracks: device 3, address and age 3, the "current" mark 2, and the
// action in the last two, ending on the last column whether or not the mark is there.
const ACTION = 'inline-flex items-center col-span-3 col-start-4 sm:col-span-2 sm:col-start-11 lg:col-start-9 justify-self-end '
  + 'mono text-meta tracking-[0.14em] uppercase';

export function SessionsPanel() {
  const t = useTranslations('adminShell.system');
  const { sessions, status, reload, revoke } = useSessions();
  const run = useAction();
  const onRevoke = (id: string) => run(
    async () => { await revoke(id); reload(); },
    { key: `session-revoke:${id}`, success: t('sessionsRevoked') },
  );
  return (
    <div className={`${SUB} mb-12`} data-testid="system-sessions">
      <AdminSectionHead className="col-span-full mb-4">{t('sessions')}</AdminSectionHead>
      <ListPane
        status={status}
        count={sessions.length}
        empty={
          <div className="col-span-full mono text-meta text-(--color-faint)" data-testid="sessions-empty">
            {t('sessionsEmpty')}
          </div>
        }
      >
        <div className={SUB}>
          {sessions.map((s) => <SessionRowView key={s.id} row={s} onRevoke={onRevoke} />)}
        </div>
      </ListPane>
    </div>
  );
}

function SessionRowView({ row, onRevoke }: { row: SessionRow; onRevoke: (id: string) => Promise<void> }) {
  return (
    <div
      className={`${SUB} items-baseline gap-y-1 py-2 border-b border-(--color-rule)/50`}
      data-row="session"data-testid={`session-row-${row.id}`}
      data-current={row.current ? 'true' : 'false'}
    >
      <SessionInfo row={row} />
      <SessionAction row={row} onRevoke={onRevoke} />
    </div>
  );
}

function SessionInfo({ row }: { row: SessionRow }) {
  const t = useTranslations('adminShell.system');
  const stamp = useStamp();
  const device = useDeviceLabel();
  return (
    <>
      <div className="col-span-full sm:col-span-4 lg:col-span-3 font-serif text-body text-(--color-ink) min-w-0">
        {device(row.user_agent)}
      </div>
      <div className="col-span-full sm:col-span-4 lg:col-span-3 mono text-meta text-(--color-muted) tabular-nums" title={stamp.minute(row.created_at)}>
        {ipLabel(row.ip_address, t('sessionsUnknownIp'))} · {stamp.ago(row.created_at)}
      </div>
      {row.current
        ? <span className="col-span-3 sm:col-span-2 mono text-meta tracking-[0.14em] uppercase text-(--color-accent)" data-testid="session-current">{t('sessionsCurrent')}</span>
        : null}
    </>
  );
}

function ipLabel(ip: string, unknown: string): string {
  return ip === '' ? unknown : ip;
}

// SignOutHere —— signing out waits on the server; the button stays aria-busy until it lands.
function SignOutHere() {
  const t = useTranslations('adminShell.system');
  const pending = usePending();
  return (
    <button
      type="button"
      className={`sm-pending sm-hit ${ACTION} text-(--color-accent) hover:underline`}
      data-testid="session-signout-here"
      {...pending.props(() => signOut())}
    >
      {t('sessionsSignOutHere')}
    </button>
  );
}

function SessionAction({ row, onRevoke }: { row: SessionRow; onRevoke: (id: string) => Promise<void> }) {
  const t = useTranslations('adminShell.system');
  const device = useDeviceLabel();
  return row.current
    ? <SignOutHere />
    : (
      // Revoking signs that device out at once, with no undo → it asks in place first.
      <ConfirmDelete
        label={t('sessionsRevoke')} name={device(row.user_agent)} testId={`session-revoke-${row.id}`}
        onConfirm={() => onRevoke(row.id)}
        className="col-span-full sm:col-span-4 sm:col-start-9 lg:col-start-7 justify-self-end"
      />
    );
}
