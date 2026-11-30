// AccountSection —— /admin/account. Owner self-manages identity fields: full_name /
// email / password.
//
// Three independent form blocks; both email and password require the current
// password first. Frontend validation is shallow (it only blocks obvious
// errors; the backend usecase is the real guard).

'use client';

import { useCallback, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

import { SectionHeader } from '@/components/admin/SectionHeader';
import { LocaleSwitch } from '@/components/page/LocaleSwitch';
import { EmailBlock } from '@/components/admin/sections/account/EmailBlock';
import { PasswordBlock } from '@/components/admin/sections/account/PasswordBlock';
import { HandleEditor } from '@/components/admin/sections/page/HandleEditor';
import { PublicURLEditor } from '@/components/admin/sections/page/PublicURLEditor';
import { DomainEditor } from '@/components/admin/sections/page/DomainEditor';
import { BYOAIEditor } from '@/components/admin/sections/page/BYOAIEditor';
import {
  AcctBlock, SaveBtn, TextField,
} from '@/components/admin/sections/account/atoms';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import { fullNameChecks, recoveryRowView } from '@/lib/admin/account-form';
import { useAdminSession } from '@/lib/admin/use-admin-session';
import { pickHandle } from '@/lib/admin/use-handle';
import { useAccount, type AccountHook } from '@/lib/admin/use-account';
import { adminAPI } from '@/lib/api/admin';
import { usePending } from '@/lib/ui/use-pending';
import { useOutbound } from '@/lib/admin/use-outbound';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';

export function AccountSection() {
  const t = useTranslations('adminShell.account');
  const session = useAdminSession();
  const account = useAccount();
  useEffectErrorToast(account.error);
  return (
    <>
      <SectionHeader kicker={t('kickerOwner')} slug="account" />
      {/* In the order a newcomer asks: who am I here, how do I sign in, what if I forget, where do
          people find me. Then the rest, behind "more". Two to a row: five of the ten tracks each. */}
      <div className="sg-panel sg-cards">
        <ProfileCard hook={account} session={session} />
        <SecurityCard />
        <SiteCard />
        <MoreCards />
      </div>
    </>
  );
}

// SiteCard —— where this instance lives on the web: public URL (QR / canonical),
// URL handle, and the custom-domain allow-list. Moved here from the old homepage
// editor when the homepage became a microsite — these are instance settings, not
// page content, so they belong with the owner's other settings.
function SiteCard() {
  const td = useTranslations('adminIntegrations.design.account');
  const view = useSiteView();
  return (
    <div className="sg-panel sg-rule sg-5">
      <div className="sm-smallcaps">{td('address')}</div>
      <p className="font-serif text-small text-(--color-muted)">{td('addressWhy')}</p>
      <div className="sg-panel">
        <PublicURLEditor current={view.publicURL} onChanged={view.setPublicURL} />
        <HandleEditor current={view.handle} onChanged={view.setHandle} />
        <DomainEditor handle={view.handle} />
      </div>
    </div>
  );
}

// MoreCards —— language, bring-your-own-AI and spending: settings a newcomer does not need first,
// one disclosure down. Full width; inside, two to a row like the cards above.
function MoreCards() {
  const td = useTranslations('adminIntegrations.design.account');
  return (
    <details className="sg-panel sg-rule">
      <summary className="sm-hit cursor-pointer list-none font-serif text-lead text-(--color-ink)">
        <span className="sm-g-more">{td('more')}</span>
      </summary>
      <div className="sg-detail-body sg-cards">
        <LanguageCard />
        <ByoaiCard />
        <InferenceCard />
      </div>
    </details>
  );
}

// ByoaiCard —— visitors without a code may chat with their own API key against the
// public corpus. The toggle is an instance setting; moved here with the site block.
function ByoaiCard() {
  const t = useTranslations('adminShell.account');
  return (
    <div className="sg-panel sg-rule sg-5">
      <div className="sm-smallcaps">{t('byoaiMode')}</div>
      <BYOAIEditor />
    </div>
  );
}

interface SiteView {
  handle: string;
  publicURL: string;
  setHandle: (h: string) => void;
  setPublicURL: (u: string) => void;
}

function useSiteView(): SiteView {
  const session = useAdminSession();
  const [handleOverride, setHandleOverride] = useState<string | null>(null);
  const [publicURLOverride, setPublicURLOverride] = useState<string | null>(null);
  const seed = readyOwnerSeed(session);
  return {
    handle: pickHandle(handleOverride, seed.handle),
    publicURL: publicURLOverride ?? seed.publicURL,
    setHandle: setHandleOverride,
    setPublicURL: setPublicURLOverride,
  };
}

function readyOwnerSeed(
  s: ReturnType<typeof useAdminSession>,
): { handle: string; publicURL: string } {
  return s.kind === 'ready'
    ? { handle: s.session.handle, publicURL: s.session.public_url }
    : { handle: '', publicURL: '' };
}

// LanguageCard —— the owner's interface language. Switching navigates to the `/<locale>/…` prefix
// (the same mechanism as the visitor top-bar switcher), which persists the choice via cookie, so
// the whole admin + the public pages follow it. The control lives here so it's in one settings home.
function LanguageCard() {
  const t = useTranslations('adminShell.account');
  return (
    <div className="sg-panel sg-rule sg-5">
      <div className="sm-smallcaps">{t('language')}</div>
      {/* As wide as the switcher's list, so the list opens under its own label at the card's first
          column line instead of at the card's far edge. */}
      <div className="w-28"><LocaleSwitch start /></div>
      <p className="text-meta text-(--color-muted)">{t('languageSub')}</p>
    </div>
  );
}

function pickFullName(s: ReturnType<typeof useAdminSession>): string {
  return s.kind === 'ready' ? s.session.full_name : '';
}

function pickEmail(s: ReturnType<typeof useAdminSession>): string {
  return s.kind === 'ready' ? s.session.email : '';
}

// pickPendingEmail —— whether an unconfirmed change exists. **Read from the session**,
// never store a second copy in the component: if the owner closes the tab and comes
// back, the pending state is still in the DB, but a component useState would be gone
// (a fact belongs to whoever produces it; everywhere else only queries it).
function pickPendingEmail(s: ReturnType<typeof useAdminSession>): string {
  return s.kind === 'ready' ? (s.session.pendingEmail ?? '') : '';
}

// pickPendingMail —— the pending change's confirmation-mail state, from the same session.
function pickPendingMail(s: ReturnType<typeof useAdminSession>): string {
  return s.kind === 'ready' ? s.session.pendingMailState : '';
}


// ProfileCard —— "your name": the one thing visitors see of this page. Signing in (email and
// password) is its own card next to it; recovery is the card after.
function ProfileCard({ hook, session }: { hook: AccountHook; session: ReturnType<typeof useAdminSession> }) {
  const td = useTranslations('adminIntegrations.design.account');
  return (
    <>
      <div className="sg-panel sg-rule sg-5">
        <div className="sm-smallcaps">{td('name')}</div>
        <FullNameBlock hook={hook} initialValue={pickFullName(session)} />
      </div>
      <div className="sg-panel sg-rule sg-5">
        <div className="sm-smallcaps">{td('signIn')}</div>
        <EmailBlock
          hook={hook} initialValue={pickEmail(session)}
          pending={pickPendingEmail(session)}
          pendingMail={pickPendingMail(session)}
        />
        <PasswordBlock hook={hook} />
      </div>
    </>
  );
}

// SecurityCard —— "if you forget your password": the recovery phrase. Without mail it cannot be
// sent, so the card says why and links to the one place that changes it (R4), instead of a grey key.
function SecurityCard() {
  const td = useTranslations('adminIntegrations.design.account');
  const canDeliver = useOutbound().status?.connected ?? false;
  return (
    <div className="sg-panel sg-rule sg-5">
      <div className="sm-smallcaps">{td('recovery')}</div>
      <RecoveryBody canDeliver={canDeliver} />
    </div>
  );
}

function RecoveryBody({ canDeliver }: { canDeliver: boolean }) {
  return canDeliver ? <RecoveryRow canDeliver={canDeliver} /> : <NeedsMail />;
}

// NeedsMail —— the recovery card's face while mail isn't connected: the reason and the one link,
// in place of a key that cannot be pressed.
function NeedsMail() {
  const td = useTranslations('adminIntegrations.design.account');
  return (
    <p className="font-serif text-body text-(--color-muted)" data-testid="recovery-needs-mail">
      {td('recoveryNeedsMail')}{' '}
      <Link href="/admin/suppliers" className="sm-hit inline-flex items-center mono text-meta text-(--color-ink) underline underline-offset-4 hover:decoration-2">
        <span className="sm-g-next">{td('connectMail')}</span>
      </Link>
    </p>
  );
}

// RecoveryRow —— generate a recovery phrase (emailed to the owner). Enabled only once a mail
// supplier is verified (recoveryRowView owns that copy/gating); the button POSTs and toasts.
function RecoveryRow({ canDeliver }: { canDeliver: boolean }) {
  const t = useTranslations('adminShell.account');
  const view = recoveryRowView(canDeliver);
  const toast = useToast();
  // The promise decides how long the button is busy (usePending in SecurityRow): never disabled while
  // it sends, so focus stays; a repeat press is ignored.
  const generate = useCallback(async () => {
    try {
      await adminAPI.postVoid('/account/recovery', {});
      toast.success(t('recoverySent'));
    } catch {
      toast.error(t('recoveryError'));
    }
  }, [toast, t]);
  return (
    <SecurityRow
      label={t('recoveryLabel')} detail={t(view.detailKey)} actionLabel={t('generate')} note={t(view.noteKey)}
      onAction={canDeliver ? generate : undefined}
      disabled={!canDeliver}
    />
  );
}

const noAction = () => undefined;

interface SecurityRowProps {
  label: string;
  detail: string;
  actionLabel: string;
  // note —— what the action does, or why it is disabled; visible text under the label.
  note: string;
  // onAction —— click handler; when omitted the row is a disabled placeholder.
  onAction?: () => unknown;
  disabled?: boolean;
}

// The note (what the button does, or why it is off) is visible text under the label, tied to the
// button by aria-describedby — a hover-only title reached neither touch nor keyboard users.
function SecurityRow({ label, detail, actionLabel, note, onAction, disabled = true }: SecurityRowProps) {
  const noteId = useId();
  const pending = usePending();
  return (
    <div
      data-testid="recovery-row"
      className="flex items-baseline justify-between gap-3 py-2 border-b border-(--color-rule)/60 last:border-b-0"
    >
      <div>
        <div className="font-serif text-body text-(--color-ink)">{label}</div>
        <div className="mono text-meta text-(--color-muted) mt-1">{detail}</div>
        <p id={noteId} className="font-serif text-small text-(--color-muted) mt-1">{note}</p>
      </div>
      <button
        className="sm-btn sm-btn-outline sm-btn-sm sm-pending disabled:opacity-40 disabled:cursor-not-allowed"
        type="button" disabled={disabled} aria-describedby={noteId} title={note} {...pending.props(onAction ?? noAction)}
        data-testid="recovery-generate"
      >
        {actionLabel}
      </button>
    </div>
  );
}

function InferenceCard() {
  const t = useTranslations('adminShell.account');
  return (
    <div className="sg-panel sg-rule sg-5">
      <div className="sm-smallcaps">{t('inference')}</div>
      <div className="flex flex-col gap-3">
        <div>
          <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) mb-1">{t('defaultProvider')}</div>
          <div className="mono text-small text-(--color-ink)">{t('configuredIn')}</div>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-2 border-t border-(--color-rule)/60">
          <div>
            <div className="font-serif text-body text-(--color-ink)">{t('spend30d')}</div>
            <div className="mono text-meta text-(--color-faint) mt-1">{t('spendSub')}</div>
          </div>
          <span className="mono text-body text-(--color-ink)">{t('spendUnknown')}</span>
        </div>
      </div>
    </div>
  );
}

// ─── full name block ───────────────────────────────────────

function FullNameBlock({ hook, initialValue }: { hook: AccountHook; initialValue: string }) {
  const t = useTranslations('adminShell.account');
  const [raw, setRaw] = useState(initialValue);
  const toast = useToast();
  const td = useTranslations('adminIntegrations.required');
  const { missing, gate } = useRequiredGate(FULL_NAME_REASON_ID);
  const save = () => void runSaveFullName(hook, raw, toast, (name) => t('nameUpdated', { name }));
  return (
    <AcctBlock blurb={t('fullNameBlurb')}>
      <div className="flex items-end gap-3">
        <TextField label={t('fullName')}>
          {(id) => (
            <input
              id={id} type="text" value={raw} onChange={(e) => setRaw(e.target.value)}
              spellCheck={false} autoComplete="name" data-testid="account-full-name-input"
              className="sm-field-input sm-field-lg flex-1 min-w-0"
            />
          )}
        </TextField>
        <SaveBtn
          testid="account-full-name-save"
          busy={hook.pending}
          label={t('saveName')}
          onClick={() => gate(fullNameChecks(raw, initialValue), save)}
        />
      </div>
      <Reason testid={FULL_NAME_REASON_ID} text={missing && td(missing.key)} />
    </AcctBlock>
  );
}

async function runSaveFullName(
  hook: AccountHook, raw: string,
  toast: { success: (m: string) => void },
  msg: (name: string) => string,
): Promise<void> {
  const next = await hook.updateFullName(raw);
  next && toast.success(msg(next));
}

// The password block lives in account/PasswordBlock.tsx.

// Reason —— why a save press did nothing. Always mounted and not live: focus moving into the flagged
// field reads it once. The testid doubles as its id, which the flagged field lists in aria-describedby.
function Reason({ testid, text }: { testid: string; text: string | null }) {
  return <p id={testid} className="mono text-meta text-(--color-accent)" data-testid={testid}>{text}</p>;
}

const FULL_NAME_REASON_ID = 'account-full-name-reason';

// ─── shared atoms ──────────────────────────────────────────

