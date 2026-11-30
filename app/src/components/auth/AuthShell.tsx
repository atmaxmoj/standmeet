// AuthShell — page shell shared by /setup and /login.
//
// Visually matches docs/design/project/login.html:
//   - DeployStrip (top): standmeet / self-hosted · v + deploy host + instance hash
//   - Two-column grid (lg+): main form + SidePanel "what you get"
//   - Footer: docs / source links

'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { useAppVersion } from '@/lib/app-version';
import { useInstanceHash } from '@/lib/auth/use-instance-hash';

// showOffers —— the "what you get" pitch belongs only where an owner decides to claim a fresh
// instance. Off by default: login, recover, reset and confirm-email are single-column forms.
// /setup gives its own `aside`, which replaces the pitch.
export function AuthShell({
  children,
  showOffers = false,
  aside,
}: {
  children: ReactNode;
  showOffers?: boolean;
  // aside —— a page's own right column (first-run setup says what the owner gets); replaces the
  // generic offers panel.
  aside?: ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col">
      <DeployStrip />
      <main className="flex-1 sm-span-12 py-12 lg:py-16">
        <ShellBody showOffers={showOffers} aside={aside}>{children}</ShellBody>
      </main>
      <AuthFooter />
    </div>
  );
}

function ShellBody({ children, showOffers, aside }: { children: ReactNode; showOffers: boolean; aside?: ReactNode }) {
  // The page's twelve columns: the form takes 1–7 and the right column 9–12; alone, the form takes 1–6.
  const side = aside ?? OFFER_PANEL[String(showOffers)];
  const form = FORM_SPAN[String(side !== null)];
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-(--grid-gutter) gap-y-12">
      <div className={form}>{children}</div>
      {side}
    </div>
  );
}

const OFFER_PANEL: Record<string, ReactNode> = { true: <SidePanel />, false: null };
const FORM_SPAN: Record<string, string> = { true: 'lg:col-span-7 min-w-0', false: 'lg:col-span-6 min-w-0' };

// SetupAside —— first-run setup's right column: what the owner gets, in three plain lines.
export function SetupAside() {
  const t = useTranslations('auth.setup.design');
  return (
    <aside className="lg:col-span-4 lg:col-start-9 min-w-0 border-t border-(--color-rule) pt-4 flex flex-col gap-4">
      <div className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{t('getTitle')}</div>
      {(['get1', 'get2', 'get3'] as const).map((k) => (
        <p key={k} className="font-serif text-body text-(--color-ink)">{t(k)}</p>
      ))}
    </aside>
  );
}

function DeployStrip() {
  const { hash, host } = useInstanceHash();
  const version = useAppVersion();
  const t = useTranslations('auth.shell');
  return (
    <div className="border-b border-(--color-rule) sm-bar-x py-3 flex items-center justify-between mono text-meta tracking-[0.12em]">
      <div className="flex items-baseline gap-3 uppercase">
        <span className="text-(--color-ink)">{t('brand')}</span>
        <span className="text-(--color-faint)">/</span>
        <span className="text-(--color-muted)">{t('selfHosted')}</span>
        <span className="ml-3 inline-flex items-center gap-2">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-(--color-accent) live-dot" />
          <span data-testid="app-version" className="text-(--color-faint) text-meta">{version}</span>
        </span>
      </div>
      <div className="hidden md:flex items-baseline gap-4 text-(--color-faint)">
        <span>{t('deployedAt')}</span>
        <span className="text-(--color-muted)">{host}</span>
        <span>·</span>
        <span>{t('instance')}</span>
        <span className="text-(--color-muted)">{hash}</span>
      </div>
    </div>
  );
}

// SidePanel —— the other auth pages say the same three plain lines as first-run setup; one copy.
function SidePanel() {
  return (
    <div data-testid="auth-offers" className="hidden lg:contents">
      <SetupAside />
    </div>
  );
}

function AuthFooter() {
  const t = useTranslations('auth.shell');
  return (
    <footer className="border-t border-(--color-rule)">
      <div className="sm-span-12 py-8 mono text-meta tracking-[0.06em] text-(--color-muted) flex flex-col md:flex-row md:items-baseline md:justify-between gap-2">
        <div>
          <span className="text-(--color-ink)">{t('brand')}</span>
          <span className="text-(--color-faint) mx-2">·</span>
          <span>{t('tagline')}</span>
        </div>
        <div className="flex items-baseline gap-4">
          <a className="sm-hit inline-flex items-center hover:text-(--color-ink)" href="https://github.com/atmaxmoj/standmeet">{t('docs')}</a>
          <a className="sm-hit inline-flex items-center hover:text-(--color-ink)" href="https://github.com/atmaxmoj/standmeet">{t('source')}</a>
        </div>
      </div>
    </footer>
  );
}
