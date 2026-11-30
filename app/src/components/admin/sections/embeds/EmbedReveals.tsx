// EmbedReveals —— the two one-time popups of /admin/embeds: the paste-ready snippet right after an
// embed is created (it carries the private key), and an update hook's signing secret right after an
// edit attached one. Both secrets are given once, so the copy says so.

'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { ModalShell } from '@/components/admin/modals/ModalShell';
import { widgetSnippet, type CreatedEmbed } from '@/lib/admin/use-embeds';

export function RevealSlot({ embed, onClose }: { embed: CreatedEmbed | null; onClose: () => void }) {
  return embed ? <SnippetReveal embed={embed} onClose={onClose} /> : null;
}

// HookSecretReveal —— pops up once after an edit attached an update hook: the secret the
// receiving site verifies signatures with. Nothing to show ('') → nothing rendered.
export function HookSecretReveal({ secret, onClose }: { secret: string; onClose: () => void }) {
  const t = useTranslations('adminAccess.embeds');
  return secret === '' ? null : (
    <ModalShell onClose={onClose} kicker={t('hookRevealKicker')} title={t('hookRevealTitle')} maxWidth={640}>
      <div className="px-6 py-6"><HookSecretBlock secret={secret} /></div>
    </ModalShell>
  );
}

// HookSecretBlock —— the update hook's signing secret with a copy button; the secret is given
// once, so the copy says so.
function HookSecretBlock({ secret }: { secret: string }) {
  const t = useTranslations('adminAccess.embeds');
  const labelId = useId();
  return secret === '' ? null : (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-4">
        <span id={labelId} className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
          {t('hookSecretLabel')}
        </span>
        <CopyButton testid="embed-update-hook-secret-copy" text={secret} labelId={labelId} />
      </div>
      <pre
        data-testid="embed-update-hook-secret"
        className="mono text-meta text-(--color-ink) bg-(--color-surface)/40 border border-(--color-rule) rounded-[3px] p-3 whitespace-pre-wrap break-all"
      >{secret}</pre>
      <p className="font-serif text-small italic text-(--color-muted)">{t('hookSecretOnce')}</p>
    </div>
  );
}

// CopyButton —— copies arbitrary text and says beside the button whether it worked. The result is
// inline, not a toast: a toast would sit behind the modal.
// A screen reader skips a status identical to the last one, so a repeat gets a trailing no-break
// space: unread, but it makes the second "copied" a new message.
const fresh = (m: string) => (prev: string) => (prev === m ? `${m} ` : m);

// labelId —— the row's label: two copy buttons share one dialog, so each name says what it copies.
function CopyButton({ testid, text, labelId }: { testid: string; text: string; labelId: string }) {
  const t = useTranslations('adminAccess.embeds');
  const selfId = useId();
  const [msg, setMsg] = useState('');
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg(fresh(t('copied')));
    } catch {
      setMsg(fresh(t('copyFailed')));
    }
  }, [text, t]);
  return (
    <span className="inline-flex items-center gap-3">
      <span role="status" className="mono text-meta text-(--color-muted)" data-testid={`${testid}-status`}>
        {msg}
      </span>
      <button
        type="button" data-testid={testid} onClick={() => void copy()}
        id={selfId} aria-labelledby={`${selfId} ${labelId}`}
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2"
      >
        {t('copySnippet')}
      </button>
    </span>
  );
}

// SnippetReveal —— pops up once after creation: the full paste-ready widget snippet
// (with the private key), to copy. The private key is only obtainable at this
// moment — closing the dialog loses it, so the copy must say "copy now, this won't
// show again".
function SnippetReveal({ embed, onClose }: { embed: CreatedEmbed; onClose: () => void }) {
  const t = useTranslations('adminAccess.embeds');
  const [origin, setOrigin] = useState('');
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const text = widgetSnippet(origin, embed.id, embed.key_id, embed.private_key);
  const labelId = useId();
  return (
    <ModalShell onClose={onClose} kicker={t('revealKicker')} title={t('revealTitle')} maxWidth={640}>
      <div className="px-6 py-6 space-y-4">
        <p className="font-serif text-small text-(--color-amber)">{t('revealWarning')}</p>
        <div className="flex items-center justify-between gap-4">
          <span id={labelId} className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
            {t('snippetLabel')}
          </span>
          <CopyButton testid="embed-reveal-copy" text={text} labelId={labelId} />
        </div>
        <pre
          data-testid="embed-reveal-snippet"
          className="mono text-meta text-(--color-ink) bg-(--color-surface)/40 border border-(--color-rule) rounded-[3px] p-3 overflow-x-auto whitespace-pre-wrap break-all"
        >{text}</pre>
        <HookSecretBlock secret={embed.secret} />
      </div>
    </ModalShell>
  );
}
