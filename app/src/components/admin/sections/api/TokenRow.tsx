// TokenRow — Phase C: row view of one MCP key. Shows label (token.name),
// key_id (token.id) — the public identifier, written into credentials.json.
// The private key isn't stored server-side; owner already Downloaded the
// .pem at generate time, so this list has no plaintext to show.

'use client';

import { useTranslations } from 'next-intl';

import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { type TokenItem, tokenUsedFromView } from '@/lib/admin/use-tokens';
import { useAction } from '@/lib/ui/use-action';
import { useStamp } from '@/lib/ui/use-stamp';

type Props = {
  token: TokenItem;
  deleteToken: (id: string) => Promise<void>;
};

export function TokenRow({ token, deleteToken }: Props) {
  return (
    <li className="sg-row sg-rule" data-row="api-token">
      <TokenRowHead token={token} deleteToken={deleteToken} />
      <KeyIDRow keyID={token.id} />
    </li>
  );
}

// scopeWord —— a scope in plain words ("write" → "write notes"); a scope the catalog does not know
// yet shows as itself rather than disappearing.
function scopeWord(t: ReturnType<typeof useTranslations>, scope: string): string {
  return t.has(`scope.${scope}`) ? t(`scope.${scope}`) : scope;
}

function TokenRowHead({ token, deleteToken }: Props) {
  const t = useTranslations('adminIntegrations.tokenRow');
  const ts = useTranslations('adminIntegrations.design.claude');
  const stamp = useStamp();
  return (
    <div className="sg-row sg-inline-sm">
      <div className="sg-8 flex flex-col gap-1">
        <div className="font-serif text-(--color-ink) text-body font-medium tracking-[-0.005em]">
          {token.name}
        </div>
        <div className="mono text-meta tracking-[0.06em] text-(--color-faint)">
          {t('meta', {
            created: stamp.minute(token.created_at),
            lastUsed: token.last_used_at ? stamp.minute(token.last_used_at) : t('never'),
          })}
        </div>
        <LastUsedFrom token={token} />
        <div
          data-testid={`token-scopes-${token.name}`}
          className="mono text-meta tracking-[0.04em] text-(--color-faint)"
        >
          {t('scopes', { list: token.scopes.map((s) => scopeWord(ts, s)).join(' · ') })}
        </div>
        <ToolList token={token} />
      </div>
      <span className="sg-2 sg-end"><RevokeBtn token={token} deleteToken={deleteToken} /></span>
    </div>
  );
}

// ToolList — the only tools the key may call (job-loop roadmap 8.5.a); a key without a list says
// nothing here, its scopes line already says what it may do.
function ToolList({ token }: { token: TokenItem }) {
  const t = useTranslations('adminIntegrations.tokenRow');
  return token.tools.length === 0 ? null : (
    <div
      data-testid={`token-tools-${token.name}`}
      className="mono text-meta tracking-[0.04em] text-(--color-faint)"
    >
      {t('tools', { list: token.tools.join(' · ') })}
    </div>
  );
}

// LastUsedFrom — where the key was last used (device · ip). Shown only once it has been used and
// we captured the origin (see tokenUsedFromView); a never-used or pre-feature key shows nothing.
function LastUsedFrom({ token }: { token: TokenItem }) {
  const t = useTranslations('adminIntegrations.tokenRow');
  const v = tokenUsedFromView(token);
  return v.shown ? (
    <div
      data-testid={`token-lastused-${token.name}`}
      className="mono text-meta tracking-[0.04em] text-(--color-faint) truncate max-w-full"
    >
      {t('lastFrom', { device: v.device, ip: v.ip })}
    </div>
  ) : null;
}

function RevokeBtn({ token, deleteToken }: Props) {
  // Revoking cannot be undone (no trash) → ask in place first; useAction handles the outcome
  // (success toast / failure report).
  const run = useAction();
  const t = useTranslations('adminIntegrations.tokenRow');
  return (
    <ConfirmDelete
      label={t('revoke')} name={token.name} testId={`token-delete-${token.name}`}
      onConfirm={() => run(() => deleteToken(token.id), { key: `token-delete:${token.id}`, success: t('deletedToast') })}
    />
  );
}

function KeyIDRow({ keyID }: { keyID: string }) {
  const t = useTranslations('adminIntegrations.tokenRow');
  return (
    <div className="sg-row">
      <span className="sg-label">{t('keyId')}</span>
      <code className="sg-8 mono truncate text-small text-(--color-muted)">
        {keyID}
      </code>
    </div>
  );
}
