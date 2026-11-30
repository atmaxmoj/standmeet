// NewlyCreatedBanner — the key just generated, handed over as the one file step 2 asks for:
// `~/.standmeet/credentials.json`, holding the key's id and its private part. Shown once: after
// "done", the server never returns the private part again (to get another, revoke and generate).

'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';

interface CreatedToken { plaintext: string; name: string; id: string }

type Props = { created: CreatedToken | null; dismiss: () => void };

export const CREDS_FILE = '~/.standmeet/credentials.json';

export function NewlyCreatedBanner({ created, dismiss }: Props) {
  return created ? <Card created={created} dismiss={dismiss} /> : null;
}

// credsFile — the exact contents the MCP client reads from STANDMEET_CREDS_PATH.
function credsFile(c: CreatedToken): string {
  return `${JSON.stringify({ keyId: c.id, privateKeyPem: c.plaintext }, null, 2)}\n`;
}

function Card({ created, dismiss }: { created: CreatedToken; dismiss: () => void }) {
  const t = useTranslations('adminIntegrations.newlyCreated');
  const body = credsFile(created);
  // The banner replaces the form that held focus: focus moves to its heading, never <body>
  // (the RequestPanel SentConfirmation pattern).
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headRef.current?.focus(); }, []);
  return (
    <div className="sg-panel sg-rule is-accent" data-testid="new-token">
      <h3 ref={headRef} tabIndex={-1} className="m-0 font-normal outline-none mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
        {t('warning')}
      </h3>
      <p className="sg-8 font-serif text-body text-(--color-ink)">
        {t('saveAs', { name: created.name })} <code className="mono text-small">{CREDS_FILE}</code>
      </p>
      <code
        data-testid="key-creds"
        className="sg-8 sg-box mono text-meta block whitespace-pre-wrap break-all max-h-48 overflow-y-auto"
      >
        {body}
      </code>
      <a
        href={`data:application/json;base64,${btoa(body)}`}
        download="credentials.json"
        data-testid="key-creds-download"
        className="sm-hit justify-self-start mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2"
      >
        {t('download')}
      </a>
      <p className="sg-8 font-serif text-small text-(--color-muted)">{t('saveHow')}</p>
      <DismissBtn dismiss={dismiss} />
    </div>
  );
}

function DismissBtn({ dismiss }: { dismiss: () => void }) {
  const t = useTranslations('adminIntegrations.newlyCreated');
  return (
    <button
      type="button"
      onClick={dismiss}
      className="sm-hit justify-self-start sm-btn sm-btn-ghost sm-btn-sm"
    >
      {t('dismiss')}
    </button>
  );
}
