// ConvList —— "who came", in plain words. One row per conversation (a question and its answer is one
// turn): when, who and how they got in, how it went, and the one thing to do — read it.
//
// Columns (content tracks 3–12): when 3–4, who 5–7, how it went 8–10, read it ending on 12.

'use client';

import { useTranslations } from 'next-intl';

import type { ConversationsHook, ConvView } from '@/lib/admin/use-conversations';
import { useStamp } from '@/lib/ui/use-stamp';

type Words = ReturnType<typeof useTranslations<'adminShell.visitWords'>>;

// The mood word the backend gives, said as a short phrase a person would use; unknown moods say nothing.
function moodWord(t: Words, sentiment: string): string {
  return t.has(`mood.${sentiment}`) ? t(`mood.${sentiment}`) : '';
}

// How they got in: their code's name, or "no code". code_label is the name the code was given (who
// it is for), not the code itself.
const VIA_KEY: Record<string, 'viaPublic' | 'viaByoai'> = { public: 'viaPublic', BYOAI: 'viaByoai', byoai: 'viaByoai' };

function viaWord(t: Words, conv: ConvView): string {
  const key = VIA_KEY[conv.code_label];
  return key === undefined ? t('viaCode', { label: conv.code_label }) : t(key);
}

// A conversation with no question yet is its own state: they came in and asked nothing.
function asked(t: Words, n: number): string {
  return n === 0 ? t('askedNothing') : t('questions', { n });
}

function howItWent(t: Words, conv: ConvView): string {
  return [asked(t, conv.turns), moodWord(t, conv.sentiment)].filter(Boolean).join(' · ');
}

// ConvHeadline —— one sentence over the list. Counted from what is loaded.
export function ConvHeadline({ hook }: { hook: ConversationsHook }) {
  const t = useTranslations('adminShell.visitWords');
  const questions = hook.rows.reduce((n, r) => n + r.turns, 0);
  return hook.rows.length === 0 ? null : (
    <p className="col-span-full lg:col-span-7 m-0 mb-6 font-serif text-lead text-(--color-ink)" data-testid="conv-headline">
      {t('headline', { conversations: hook.rows.length, questions })}
    </p>
  );
}

export function ConvList({ hook }: { hook: ConversationsHook }) {
  return (
    <ul className="col-span-full grid grid-cols-subgrid list-none p-0 m-0 border-t border-(--color-rule)" data-testid="conv-table">
      {hook.rows.map((c) => (
        <ConvRow key={c.id} conv={c} onOpen={() => hook.openConversation(c.id)} />
      ))}
    </ul>
  );
}

function ConvRow({ conv, onOpen }: { conv: ConvView; onOpen: () => void }) {
  const t = useTranslations('adminAccess.codeNames');
  const w = useTranslations('adminShell.visitWords');
  const stamp = useStamp();
  const visitor = conv.visitor || w('anonymous');
  return (
    <li className="col-span-full grid grid-cols-subgrid gap-y-1 py-4 border-b border-(--color-rule) lg:items-baseline">
      <span className="col-span-full lg:col-span-2 mono text-meta text-(--color-muted)" title={stamp.minute(conv.last)}>{stamp.ago(conv.last)}</span>
      <div className="col-span-full lg:col-span-3 flex flex-col gap-1 min-w-0">
        <span className="font-serif text-body text-(--color-ink) truncate">{visitor}</span>
        <span className="mono text-meta text-(--color-muted)">{viaWord(w, conv)}</span>
        {conv.from === '' ? null : (
          <span className="mono text-meta text-(--color-muted) break-words" data-testid="conv-from">{conv.from}</span>
        )}
      </div>
      <div className="col-span-full lg:col-span-3 flex flex-col gap-1">
        <span className="font-serif text-small text-(--color-ink)">{howItWent(w, conv)}</span>
        <PrivateLine hits={conv.private_hits} />
      </div>
      <span className="col-span-full lg:col-span-2 lg:justify-self-end">
        <button type="button" onClick={onOpen} aria-label={t('readItAria', { visitor })} className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2">
          {w('readIt')}
        </button>
      </span>
    </li>
  );
}

// A question that touched something only you can read is worth a look; say it once, in words.
function PrivateLine({ hits }: { hits: number }) {
  const t = useTranslations('adminShell.visitWords');
  return hits > 0
    ? <span className="font-serif text-small text-(--color-ink)">{t('privateHits', { n: hits })}</span>
    : null;
}
