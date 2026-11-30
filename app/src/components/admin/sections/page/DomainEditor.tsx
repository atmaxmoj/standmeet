// DomainEditor — custom domain allow-list editor (read/write wired: GET/POST/DELETE
// /allowed-domains). The "verified" badge is cosmetic — the app only tracks which
// domains are allowed; actual cert issuance (ACME) is done by the deploy provider's
// reverse proxy via /internal/tls-ask (prod-deploy dropped, not the app's job).
// **Not a DNS-TXT challenge, and not a blocked TODO** — this half of the app is
// complete; the other half is provider territory.

'use client';

import { useCallback, useRef, useState, type RefObject } from 'react';

import { useTranslations } from 'next-intl';

import {
  useDomain, type DomainStatus,
  domainBadge, domainHint, domainEffectiveHost,
} from '@/lib/admin/use-domain';
import { usePending } from '@/lib/ui/use-pending';
import { useRefocusOnChange } from '@/lib/ui/refocus-on-change';

type Props = { handle: string };

// useVerifyInline — verify now throws; show it inline in place (a single settings
// field, so inline reads better than a fleeting toast).
function useVerifyInline(verify: () => Promise<void>) {
  const t = useTranslations('adminPages.domain');
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async () => {
    setError(null);
    try {
      await verify();
    } catch {
      setError(t('verifyFailed'));
    }
  }, [verify, t]);
  return { error, onVerify: () => { void run(); } };
}

export function DomainEditor({ handle }: Props) {
  const d = useDomain();
  const { error, onVerify } = useVerifyInline(d.verify);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-6">
        <DefaultCard status={d.status} sanitized={d.domain} />
        <CustomCard hook={d} onVerify={onVerify} error={error} />
      </div>
      <EffectiveLine handle={handle} domain={d.domain} status={d.status} />
    </div>
  );
}

function currentHost(): string {
  return typeof window !== 'undefined' ? window.location.host : '';
}

function DefaultCard({
  status, sanitized,
}: { status: DomainStatus; sanitized: string }) {
  const t = useTranslations('adminPages.domain');
  const using = !sanitized || status !== 'verified';
  return (
    <div className={`border-t ${using ? 'border-(--color-ink)' : 'border-(--color-rule)'} pt-4`}>
      <div className="flex items-baseline justify-between mb-2">
        <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">{t('defaultLabel')}</div>
        <InUseFlag shown={using} />
      </div>
      <div className="font-serif text-(--color-ink) text-lead font-medium tracking-[-0.005em]">
        <span className="text-(--color-ink)">{currentHost()}</span>
      </div>
      <div className="mono text-meta tracking-[0.04em] text-(--color-faint) mt-1">{t('defaultHint')}</div>
    </div>
  );
}

function InUseFlag({ shown }: { shown: boolean }) {
  const t = useTranslations('adminPages.domain');
  return shown
    ? <span className="mono text-meta tracking-[0.16em] uppercase text-(--color-accent)">{t('inUse')}</span>
    : null;
}

function CustomCard({
  hook, onVerify, error,
}: { hook: ReturnType<typeof useDomain>; onVerify: () => void; error: string | null }) {
  const t = useTranslations('adminPages.domain');
  // clear and verify hide themselves once they worked: focus goes to the domain field, never <body>.
  const input = useRef<HTMLInputElement>(null);
  useRefocusOnChange(hook.valid && hook.status !== 'verified', () => input.current);
  return (
    <div className={`border-t ${hook.status === 'verified' ? 'border-(--color-ink)' : 'border-(--color-rule)'} pt-4`}>
      <div className="flex items-baseline justify-between mb-2">
        <div id="domain-custom-label" className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted)">{t('customLabel')}</div>
        <StatusBadge status={hook.status} hasDomain={Boolean(hook.domain)} />
      </div>
      <DomainInputRow hook={hook} input={input} />
      <DomainFootRow hook={hook} onVerify={onVerify} />
      <VerifyError message={error} />
    </div>
  );
}

// VerifyError — show a verify failure inline in place (next to the input, not a
// fleeting toast). Always mounted; only the text changes, so the failure is announced.
function VerifyError({ message }: { message: string | null }) {
  return (
    <p role="status" data-testid="domain-verify-error" className="sm-status-line mono text-meta tracking-[0.04em] text-(--color-accent) mt-2">
      {message ?? ''}
    </p>
  );
}

function DomainInputRow({ hook, input }: { hook: ReturnType<typeof useDomain>; input: RefObject<HTMLInputElement | null> }) {
  const t = useTranslations('adminPages.domain');
  return (
    <div className="flex items-baseline gap-2 border-b border-(--color-muted) pb-1">
      <span aria-hidden="true" className="mono text-(--color-faint)">{t('schemePrefix')}</span>
      <input
        type="text" ref={input}
        aria-labelledby="domain-custom-label"
        autoCapitalize="none" autoCorrect="off"
        value={hook.domain}
        onChange={(e) => hook.setDomain(e.target.value)}
        placeholder={t('inputPlaceholder')}
        spellCheck={false}
        autoComplete="off"
        className="flex-1 min-w-0 bg-transparent py-2 font-serif text-lead font-medium tracking-[-0.005em]"
      />
      <ClearBtn shown={Boolean(hook.domain)} onClick={() => { hook.reset(); input.current?.focus(); }} />
    </div>
  );
}

function ClearBtn({ shown, onClick }: { shown: boolean; onClick: () => void }) {
  const t = useTranslations('adminPages.domain');
  return shown ? (
    <button
      type="button"
      onClick={onClick}
      className="sm-hit inline-flex items-center mono text-meta tracking-[0.12em] text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4"
    >
      {t('clear')}
    </button>
  ) : null;
}

function DomainFootRow({
  hook, onVerify,
}: { hook: ReturnType<typeof useDomain>; onVerify: () => void }) {
  return (
    <div className="mono text-meta tracking-[0.04em] mt-2 flex items-baseline justify-between gap-3 flex-wrap">
      <FootHint valid={hook.valid} sanitized={hook.domain} />
      <VerifyBtn show={hook.valid && hook.status !== 'verified'} status={hook.status} onVerify={onVerify} />
    </div>
  );
}

function FootHint({ valid, sanitized }: { valid: boolean; sanitized: string }) {
  const t = useTranslations('adminPages.domain');
  const cls = valid ? 'text-(--color-muted)' : 'text-(--color-faint)';
  return <span className={cls}>{t(domainHint(valid, sanitized))}</span>;
}

function VerifyBtn({
  show, status, onVerify,
}: { show: boolean; status: DomainStatus; onVerify: () => void }) {
  const t = useTranslations('adminPages.domain');
  // Pending while the check runs (aria-busy + sm-pending's "…"), a repeat press ignored; the name
  // stays "verify" rather than flipping with the state.
  const pending = usePending(status === 'pending');
  return show ? (
    <button
      type="button"
      {...pending.props(onVerify)}
      className="sm-hit sm-pending sm-btn sm-btn-solid sm-btn-sm"
    >
      {t('verifyDns')}
    </button>
  ) : null;
}

function StatusBadge({
  status, hasDomain,
}: { status: DomainStatus; hasDomain: boolean }) {
  const t = useTranslations('adminPages.domain');
  const cfg = domainBadge(status, hasDomain);
  return <span className={`mono text-meta tracking-[0.16em] uppercase ${cfg.cls}`}>{t(cfg.key)}</span>;
}

function EffectiveLine({
  handle, domain, status,
}: { handle: string; domain: string; status: DomainStatus }) {
  const t = useTranslations('adminPages.domain');
  const effective = domainEffectiveHost(handle, domain, status);
  return (
    <div className="mono text-meta tracking-[0.12em] text-(--color-faint) flex items-baseline gap-2 flex-wrap">
      <span>{t('effectiveHost')}</span>
      <span className="text-(--color-ink)">{effective}</span>
      <span className="text-(--color-faint)">{t('effectiveHostNote')}</span>
    </div>
  );
}
