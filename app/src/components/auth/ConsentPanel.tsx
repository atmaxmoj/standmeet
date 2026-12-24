// ConsentPanel — the page a hosted app (Claude, ChatGPT…) sends the owner to when it asks to use
// the instance (docs/design/mcp-oauth-connector.md, section 6).
//
// It shows three facts and nothing else: who asks, where the browser goes after the answer, and
// what the app may do. The redirect host is on the page because it is the one thing a look-alike
// app cannot fake. The state machine lives in useOAuthConsent; this file picks a block by kind.

'use client';

import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import {
  useOAuthConsent, type ConsentHook, type ConsentRequest, type ConsentState,
} from '@/lib/auth/use-oauth-consent';
import { usePending } from '@/lib/ui/use-pending';

export function ConsentPanel() {
  const t = useTranslations('auth.oauthConsent');
  const params = useSearchParams();
  const hook = useOAuthConsent(params.get('request') ?? '', params.get('error') ?? '');
  return (
    <section className="rise">
      <div className="mono text-meta tracking-[0.2em] uppercase text-(--color-muted) mb-3">
        {t('eyebrow')}
      </div>
      {OUTCOMES[hook.state.kind](hook)}
    </section>
  );
}

// OUTCOMES — kind → which block to render (a lookup table, as ConfirmEmailPanel).
const OUTCOMES: Record<ConsentState['kind'], (h: ConsentHook) => ReactNode> = {
  working: () => <Working />,
  error: (h) => <Failed code={h.state.kind === 'error' ? h.state.code : ''} />,
  gone: () => <Gone />,
  ready: (h) => (h.state.kind === 'ready' ? <Ready request={h.state.request} hook={h} /> : null),
};

function Heading({ children }: { children: ReactNode }) {
  return (
    <h1 className="font-serif text-(--color-ink) text-hero font-normal tracking-[-0.02em]">
      {children}<span className="text-(--color-ink)">.</span>
    </h1>
  );
}

function Body({ children, testid }: { children: ReactNode; testid: string }) {
  return (
    <p role="status" data-testid={testid} className="font-serif text-small text-(--color-muted) mt-4">
      {children}
    </p>
  );
}

function Working() {
  const t = useTranslations('auth.oauthConsent');
  return (
    <>
      <Heading>{t('workingHeading')}</Heading>
      <Body testid="oauth-consent-working">{t('workingBody')}</Body>
    </>
  );
}

// ERROR_BODY — the sentence for an error the backend put in the URL. A code this page does not
// know reads as the general one: no raw code is shown.
const ERROR_BODY: Record<string, string> = { invalid_client: 'errorClient' };

function Failed({ code }: { code: string }) {
  const t = useTranslations('auth.oauthConsent');
  return (
    <>
      <Heading>{t('errorHeading')}</Heading>
      <Body testid="oauth-consent-error">{t(ERROR_BODY[code] ?? 'errorOther')}</Body>
    </>
  );
}

function Gone() {
  const t = useTranslations('auth.oauthConsent');
  return (
    <>
      <Heading>{t('goneHeading')}</Heading>
      <Body testid="oauth-consent-gone">{t('goneBody')}</Body>
    </>
  );
}

const WRITE = 'write';

// grantedScopes — what Allow sends: the scopes asked for, without write when the owner unticked it.
function grantedScopes(asked: readonly string[], allowWrite: boolean): string[] {
  return asked.filter((s) => allowWrite || s !== WRITE);
}

function Ready({ request, hook }: { request: ConsentRequest; hook: ConsentHook }) {
  const t = useTranslations('auth.oauthConsent');
  const [allowWrite, setAllowWrite] = useState(true);
  const scopes = grantedScopes(request.scopes, allowWrite);
  return (
    <>
      <Heading>{t('readyHeading')}</Heading>
      <dl className="mt-8 space-y-5">
        <Fact label={t('client')}>
          <span data-testid="oauth-consent-client" className="font-serif text-lead text-(--color-ink) break-words">
            {request.client_name}
          </span>
        </Fact>
        <Fact label={t('redirect')}>
          <code data-testid="oauth-consent-redirect-host" className="mono text-small text-(--color-ink) break-all">
            {request.redirect_host}
          </code>
          <span className="block font-serif text-small text-(--color-muted) mt-1">{t('redirectWhy')}</span>
        </Fact>
        <Fact label={t('may')}>
          <ScopeLine scopes={scopes} />
          <WriteChoice asked={request.scopes} on={allowWrite} set={setAllowWrite} />
        </Fact>
      </dl>
      <DecisionError failed={hook.failed} />
      <Buttons decide={(allow) => hook.decide(allow, scopes)} />
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{label}</dt>
      <dd className="m-0 mt-1">{children}</dd>
    </div>
  );
}

// ScopeLine — the scopes in the same plain words the keys list uses; a scope the catalog does not
// know shows as itself.
function ScopeLine({ scopes }: { scopes: readonly string[] }) {
  const ts = useTranslations('adminIntegrations.design.claude');
  const word = (s: string) => (ts.has(`scope.${s}`) ? ts(`scope.${s}`) : s);
  return (
    <span data-testid="oauth-consent-scopes" className="font-serif text-body text-(--color-ink)">
      {scopes.map(word).join(' · ')}
    </span>
  );
}

// WriteChoice — the owner may grant less than was asked: untick to make the app read-only. Shown
// only when the app asked to write.
function WriteChoice({ asked, on, set }: {
  asked: readonly string[]; on: boolean; set: (v: boolean) => void;
}) {
  const t = useTranslations('auth.oauthConsent');
  return asked.includes(WRITE) ? (
    <label className="sm-hit mt-2 flex items-center gap-2 font-serif text-small text-(--color-muted)">
      <input
        type="checkbox" data-testid="oauth-consent-write"
        checked={on} onChange={(e) => set(e.target.checked)}
      />
      <span>{t('allowWrite')}</span>
    </label>
  ) : null;
}

// Always in the page; only its text changes, so a failed answer is read when it arrives.
function DecisionError({ failed }: { failed: boolean }) {
  const t = useTranslations('auth.oauthConsent');
  return (
    <div role="status" className="sm-status-line-2 mono text-meta tracking-[0.06em] text-(--color-accent) mt-6">
      {failed ? <span data-testid="oauth-consent-failed">{t('decisionFailed')}</span> : null}
    </div>
  );
}

function Buttons({ decide }: { decide: (allow: boolean) => Promise<void> }) {
  const t = useTranslations('auth.oauthConsent');
  const allow = usePending();
  const deny = usePending();
  return (
    <div className="flex items-baseline justify-end gap-6 pt-2">
      <button
        type="button" data-testid="oauth-consent-deny" {...deny.props(() => decide(false))}
        className="sm-pending sm-hit mono text-meta tracking-widest uppercase text-(--color-muted) hover:text-(--color-ink) px-4 py-3"
      >
        {t('deny')}
      </button>
      <button
        type="button" data-testid="oauth-consent-allow" {...allow.props(() => decide(true))}
        className="sm-pending sm-hit mono text-meta tracking-widest uppercase text-(--color-paper) bg-(--color-ink) px-4 py-3"
      >
        <span className="sm-g-enter">{t('allow')}</span>
      </button>
    </div>
  );
}
