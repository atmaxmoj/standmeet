// ConvTranscriptModal — modal showing one conversation's full transcript.
// Each assistant message carries a "cited · <genre> · <title>" list below it: **all four
// genres are included** (output / wiki / subjectivity / writing); title is looked up by
// the id in `message.cited[genre]` against the `transcript.refs[genre]` index. This used
// to recognize only wiki and output, so a reply citing 6 subjectivity notes showed zero
// citations on the owner's transcript (F-A-39).

'use client';

import { useTranslations } from 'next-intl';

import { LoadRegion } from '@/components/admin/ListPane';
import { ModalShell } from '@/components/admin/modals/ModalShell';
import { ChatMarkdown, DiagramDiagnostics } from '@standmeet/sdk';
import {
  deriveGhostView,
  pickTranscriptState,
  type CitedGenre,
  type ConvTranscript,
  type ConvTranscriptMessage,
  type GhostLog,
} from '@/lib/admin/use-conversations';
import { downloadTranscript } from '@/lib/admin/transcript-export';
import { useStamp } from '@/lib/ui/use-stamp';

type Props = {
  transcript: ConvTranscript;
  onClose: () => void;
};

export function ConvTranscriptModal({ transcript, onClose }: Props) {
  const t = useTranslations('adminAccess');
  return (
    // View-only: the header's close is the one close (a foot holding only "close" repeated it).
    <ModalShell
      onClose={onClose}
      kicker={`${t('transcript.kicker')} · ${transcript.conversationID.slice(0, 8)}`}
      title={t('transcript.modalTitle')}
      maxWidth={720}
      actions={<DownloadButton transcript={transcript} />}
    >
      <div className="px-6 py-6" data-testid="transcript-body">
        <TranscriptBody transcript={transcript} />
        <GroundingBlock titles={transcript.grounding} />
        <GhostsBlock ghosts={transcript.ghosts} />
      </div>
    </ModalShell>
  );
}

// DownloadButton —— the whole conversation as a Markdown file; shown once there is something to
// take. It sits in the modal header, beside close, so it is in reach at any scroll position.
function DownloadButton({ transcript }: { transcript: ConvTranscript }) {
  const t = useTranslations('adminAccess');
  return pickTranscriptState(transcript) !== 'list' ? null : (
    <button
      type="button"
      data-testid="transcript-download"
      onClick={() => downloadTranscript(transcript)}
      className="sm-hit sm-btn sm-btn-outline sm-btn-sm"
    >
      <span className="sm-g-down">{t('transcript.download')}</span>
    </button>
  );
}

function TranscriptBody({ transcript }: { transcript: ConvTranscript }) {
  const te = useTranslations('adminShell.errors');
  // One LoadRegion at one position for loading and error: the failure is announced in place.
  const map = {
    loading: <LoadRegion><Loading /></LoadRegion>,
    error: <LoadRegion><ErrorBlock message={te(transcript.error ?? 'generic')} /></LoadRegion>,
    empty: <EmptyState />,
    list: <MessageList messages={transcript.messages} refs={transcript.refs} />,
  } as const;
  return map[pickTranscriptState(transcript)];
}

function Loading() {
  const t = useTranslations('adminAccess');
  return <p className="font-serif text-body italic text-(--color-muted)">{t('transcript.loading')}</p>;
}

function ErrorBlock({ message }: { message: string }) {
  return <p className="mono text-meta text-(--color-accent)">{message}</p>;
}

function EmptyState() {
  const t = useTranslations('adminAccess');
  return (
    <p className="font-serif text-body italic text-(--color-muted)">
      {t('transcript.empty')}
    </p>
  );
}

function MessageList({
  messages, refs,
}: {
  messages: readonly ConvTranscriptMessage[];
  refs: Record<CitedGenre, Record<string, string>>;
}) {
  return (
    <ul className="space-y-6">
      {messages.map((m) => <MessageItem key={m.id} message={m} refs={refs} />)}
    </ul>
  );
}

function MessageItem({
  message, refs,
}: {
  message: ConvTranscriptMessage;
  refs: Record<CitedGenre, Record<string, string>>;
}) {
  return message.role === 'event' ? (
    <li><EventLine body={message.body} at={message.created_at} /></li>
  ) : (
    <li>
      <MessageLabel role={message.role} at={message.created_at} />
      <MessageBody role={message.role} body={message.body} />
      {message.role === 'assistant' ? <CitedTail cited={message.cited} refs={refs} /> : null}
    </li>
  );
}

// EVENT_PREFIX — the prefix the event body carries (the model uses it to recognize this
// as something that happened, not something someone said). The owner-side label already
// says the same thing, so the body text doesn't need to repeat it.
const EVENT_PREFIX = '[card action] ';

// EventLine — **something that happened** in this conversation: the visitor clicked
// cancel on a sandbox card / sent a confirmation email (F-B-9). It has no speaker, so
// it isn't laid out as a question-answer turn — a vertical bar + small mono text,
// visibly distinct from visitor / ai. The previous version rendered it as an assistant
// message, so the transcript read as if "AI" said this line — a line the AI never said.
function EventLine({ body, at }: { body: string; at: string }) {
  const t = useTranslations('adminShell.visitWords');
  const stamp = useStamp();
  return (
    <div data-testid="conv-event-line" className="border-l-2 border-(--color-faint) pl-3 py-1">
      <div className="mono text-meta tracking-[0.18em] uppercase flex items-baseline gap-3">
        <span className="text-(--color-muted)">{t('eventLabel')}</span>
        <span className="text-(--color-faint) normal-case tracking-[0.06em]">
          · {stamp.minute(at)}
        </span>
      </div>
      <p className="mono text-meta text-(--color-muted) mt-1 break-words">
        {body.startsWith(EVENT_PREFIX) ? body.slice(EVENT_PREFIX.length) : body}
      </p>
    </div>
  );
}

// MessageBody — the visitor's question is plain text, rendered as-is; the AI's answer
// is markdown, rendered through **the same renderer as the visitor side**. The previous
// version stuffed both into <p>{body}</p>, so the owner read raw `## Heading` `**bold**`
// source, while the same body rendered fine in visitor chat and the report page (F-C-8).
// Reusing ChatMarkdown here instead of writing another one is the fix — "one body,
// four renderers" was the bug itself.
function MessageBody({ role, body }: { role: 'visitor' | 'assistant'; body: string }) {
  return role === 'visitor' ? (
    <p className="font-serif sm-measure text-(--color-ink) mt-2 font-[380] text-lead italic">{body}</p>
  ) : (
    <div className="font-serif sm-measure text-(--color-ink) mt-2 font-[380] text-body not-italic">
      {/* This is where the owner reviews the transcript — a diagram compile error must
          show up **here**. The same renderer on the visitor side hides it (the body
          still stands on its own), but the problem can't just disappear: the owner
          is the only one who can fix the prompt / the skill. */}
      <DiagramDiagnostics><ChatMarkdown source={body} /></DiagramDiagnostics>
    </div>
  );
}

const ROLE_WORD = { visitor: 'theyAsked', assistant: 'pageAnswered' } as const;

function MessageLabel({ role, at }: { role: 'visitor' | 'assistant'; at: string }) {
  const t = useTranslations('adminShell.visitWords');
  const text = t(ROLE_WORD[role]);
  const stamp = useStamp();
  return (
    <div className="mono text-meta tracking-[0.18em] uppercase flex items-baseline gap-3">
      <span className={role === 'visitor' ? 'text-(--color-ink)' : 'text-(--color-muted)'}>
        {text}
      </span>
      <span className="text-(--color-faint) normal-case tracking-[0.06em]">
        · {stamp.minute(at)}
      </span>
    </div>
  );
}

// CITED_ORDER — display order: output comes first ("polished, quote verbatim", matching
// visitor chat's priority), then wiki, then the owner's own two genres. **All four
// genres are included**: this used to have only wiki and output, so a reply citing
// 6 subjectivity notes showed zero citations on the transcript (F-A-39).
const CITED_ORDER: readonly CitedGenre[] = ['output', 'wiki', 'subjectivity', 'writing'];

// An answer that used no note gets its own face: that is where the owner adds one.
function NoNotesUsed() {
  const t = useTranslations('adminShell.visitWords');
  return (
    <p className="mt-2 m-0 font-serif text-small text-(--color-amber)">
      {t.rich('noNote', {
        link: (chunks) => <a href="/admin/wiki" className="sm-hit inline-flex items-center text-(--color-ink) underline underline-offset-4 hover:decoration-2">{chunks}</a>,
      })}
    </p>
  );
}

// CitedTail — which items a reply cited; all four genres go through **the one** render
// path (a second copy is exactly how the next genre gets missed). If an id has no title
// in the refs index (dirty data / already deleted), that item is skipped — better than
// showing "<missing>" and crashing the whole UI block, though this is rare in practice.
function CitedTail({
  cited, refs,
}: {
  cited: Record<CitedGenre, readonly string[]>;
  refs: Record<CitedGenre, Record<string, string>>;
}) {
  // What each genre is called on the owner's screens (the sidebar names).
  const t = useTranslations('adminShell.visitWords.used');
  const items = CITED_ORDER.flatMap((kind) =>
    cited[kind].map((id) => ({ kind, id, title: refs[kind][id] })),
  ).filter((c) => c.title);
  return items.length === 0 ? <NoNotesUsed /> : (
    <ul
      className="mt-2 space-y-1 mono text-meta tracking-[0.12em] uppercase"
      data-testid="transcript-cited"
    >
      {items.map((c) => (
        <li key={`${c.kind}:${c.id}`} className="flex items-baseline gap-2">
          <span className={c.kind === 'output' ? 'text-(--color-ink)' : 'text-(--color-faint)'}>
            {t(c.kind)}
          </span>
          <span className="font-serif text-small italic text-(--color-muted) normal-case tracking-[0.04em]">
            {c.title}
          </span>
        </li>
      ))}
    </ul>
  );
}


// GroundingBlock — subjectivity notes that shaped this conversation but never made it
// into the visitor-facing citation footnotes (F-A-27).
//
// Why this block exists: subjectivity is designed to "shape the voice, not be cited" —
// that's intentional — but the other side assumes "what was read" is always carried by
// citation footnotes. Put the two together and the owner wrote a pile of standpoint
// notes to set the tone, yet no interface ever shows they were involved. This block is
// that missing observation point.
//
// Renders **titles only**: the owner needs to judge which notes are in play; the
// private body doesn't need to be copied here (the backend doesn't send it either).
// Kept separate from CITED rather than merged into one list — these aren't citations,
// and merging them would make it look like visitors can see them too.
function GroundingBlock({ titles }: { titles: readonly string[] }) {
  const t = useTranslations('adminAccess');
  return titles.length === 0 ? null : (
    <section
      className="mt-8 pt-6 border-t border-(--color-rule)"
      data-testid="transcript-grounding"
    >
      <h2 className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-3">
        {t('transcript.groundingTitle')}
      </h2>
      <ul className="space-y-1 mono text-meta tracking-[0.12em] uppercase">
        {titles.map((title) => (
          <li key={title} className="flex items-baseline gap-2">
            <span className="text-(--color-faint)">{t('transcript.grounded')}</span>
            <span className="font-serif text-small italic text-(--color-muted) normal-case tracking-[0.04em]">
              {title}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// GhostsBlock — H.13.e: owner-side observation of the ghost text log. Only code
// conversations have entries; other modes get an empty array → the whole block
// doesn't render. Each row: text · source · shown_at · accepted? (a check + time
// when accepted, otherwise a grey dash).
function GhostsBlock({ ghosts }: { ghosts: readonly GhostLog[] }) {
  const t = useTranslations('adminAccess');
  return ghosts.length === 0 ? null : (
    <section className="mt-8 pt-6 border-t border-(--color-rule)" data-testid="transcript-ghosts">
      <h2 className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-3">
        {t('transcript.ghostsTitle')}
      </h2>
      <ul className="space-y-2">
        {ghosts.map((s) => (
          <GhostRow key={s.id} log={s} />
        ))}
      </ul>
    </section>
  );
}

function GhostRow({ log }: { log: GhostLog }) {
  const t = useTranslations('adminAccess');
  const v = deriveGhostView(log);
  return (
    <li
      className="flex items-baseline gap-3 text-small"
      data-testid="transcript-ghost-row"
      data-source={log.source}
      data-accepted={v.acceptedAttr}
    >
      <span className={`mono text-meta tracking-[0.12em] uppercase shrink-0 ${v.sourceCls}`}>
        {t(`transcript.ghostSource.${log.source}`)}
      </span>
      <span className="font-serif text-small italic text-(--color-ink) flex-1">
        &ldquo;{log.ghost_text}&rdquo;
      </span>
      {log.count > 1 && (
        <span className="mono text-meta text-(--color-muted) shrink-0" data-testid="transcript-ghost-count">
          ×{log.count}
        </span>
      )}
      <span className="mono text-meta text-(--color-faint) shrink-0">
        {v.acceptedMark}
      </span>
    </li>
  );
}
