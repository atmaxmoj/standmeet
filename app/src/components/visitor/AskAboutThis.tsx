// AskAboutThis —— the follow-up input bar under the article/landing on
// blog/[slug] / wiki/[...path] / output/[...path]. Submit goes through
// GET `/?q=<question>` → root PageShell's useConsumeQuestionFromURL feeds it
// into chat, then replaceState clears the URL.
//
// Shared across three surfaces: blog (essay) / wiki (corpus entry) /
// output (polished). kind only affects the header copy — structure and
// behavior are identical.
//
// Design source: docs/design/project/blog.js AskAboutThis +
// docs/design/project/wiki.js sticky ask bar.

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { AskInput } from '@/components/visitor/AskInput';
import type { AskTier } from '@/lib/visitor/ask-tier';

type Kind = 'essay' | 'wiki' | 'output';

interface Props {
  title: string;
  kind?: Kind;
  // owner —— the owner's first name, for the suggested questions ("…in Nora's current work?").
  owner: string;
  // tier —— who can ask with no code (lib/visitor/ask-tier.ts). Open and key keep the row: `/` asks
  // the owner's AI, or hands the question to /gate's own-key door (ChatRoom's public hand-off), and
  // `/` is also where a code's session lives. Code: only a way to enter a code, no row that cannot
  // be answered.
  tier: AskTier;
}

// ASK_ID —— the follow-up field; the row's visible header is its <label> (one row per page).
const ASK_ID = 'ask-about-this-q';

export function AskAboutThis({ title, kind = 'essay', owner, tier }: Props) {
  return tier === 'code' ? <CodeToAsk /> : <AskRow title={title} kind={kind} owner={owner} />;
}

function AskRow({ title, kind, owner }: { title: string; kind: Kind; owner: string }) {
  const starters = useStarters(title, kind, owner);
  return (
    <section className="mt-12 pt-3 pb-4 border-t border-(--color-rule)" data-testid="ask-about-this">
      <div className="sm-span-8">
        <AskHeader title={title} kind={kind} />
        <AskForm placeholderTitle={title} firstStarter={starters[0]} />
        <AskStarters starters={starters} />
      </div>
    </section>
  );
}

// CodeToAsk —— nobody without a code can ask here: say so, with the way to enter one.
function CodeToAsk() {
  const t = useTranslations('visitor.askAboutThis');
  return (
    <section className="mt-12 pt-3 pb-4 border-t border-(--color-rule)" data-testid="ask-about-this">
      <div className="sm-span-8">
        <Link href="/gate" className="sm-hit inline-flex items-center mono text-meta tracking-[0.18em] uppercase text-(--color-ink) underline underline-offset-4">
          <span className="sm-g-next">{t('codeToAsk')}</span>
        </Link>
      </div>
    </section>
  );
}

function AskHeader({ title, kind }: { title: string; kind: Kind }) {
  const t = useTranslations('visitor.askAboutThis');
  return (
    <div className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) mb-3 flex items-baseline gap-3 flex-wrap">
      <label htmlFor={ASK_ID} className="text-(--color-ink)">{t('header', { label: t(labelKeyFor(kind)) })}</label>
      <span className="text-(--color-faint)">·</span>
      <span>{t('context', { title: title.toLowerCase() })}</span>
    </div>
  );
}

// labelKeyFor —— kind → catalog key (essay / entry / piece); the catalog
// resolves the actual word.
function labelKeyFor(kind: Kind): 'essay' | 'entry' | 'piece' {
  return kind === 'essay' ? 'essay' : kind === 'wiki' ? 'entry' : 'piece';
}

function AskForm({ placeholderTitle, firstStarter }: { placeholderTitle: string; firstStarter?: string }) {
  const t = useTranslations('visitor.askAboutThis');
  return (
    <form
      method="get"
      action="/"
      // Below 640 the field takes the whole line and the button drops under it: the placeholder
      // carries the essay's title, and beside the button on a phone it was cut mid-word.
      // sm-ask-row (grid-public.css): the row's rules frame the field, so focus thickens the bottom
      // rule to 2px ink instead of drawing a second box round the input.
      className="sm-ask-row flex flex-wrap sm:flex-nowrap items-baseline gap-x-4 gap-y-2 py-3 border-t border-b border-(--color-ink)"
      data-testid="article-ask-form"
    >
      <span className="sm-ask-prompt text-(--color-ink) font-serif shrink-0 text-title" aria-hidden="true" />
      <AskInput
        id={ASK_ID}
        placeholder={t('placeholder', { title: placeholderTitle.toLowerCase() })}
        firstStarter={firstStarter}
        className="sm-underline-bare flex-1 basis-[calc(100%-3rem)] sm:basis-0 bg-transparent font-serif italic min-w-0 text-body sm:text-lead font-[380] text-(--color-ink) placeholder:text-(--color-faint)"
      />
      <input type="hidden" name="from" value={placeholderTitle} />
      <button
        type="submit"
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.18em] uppercase text-(--color-muted) hover:text-(--color-ink) transition-colors shrink-0 ml-auto"
      >
        <span className="sm-g-enter">{t('ask')}</span>
      </button>
    </form>
  );
}

function AskStarters({ starters }: { starters: string[] }) {
  const t = useTranslations('visitor.common');
  return (
    <div className="mt-2 flex flex-wrap items-baseline gap-x-1 gap-y-2">
      <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-faint) mr-3 pt-1">
        {t('try')}
      </span>
      {starters.map((s, i) => (
        <StarterLink key={s} text={s} sep={i < starters.length - 1} />
      ))}
    </div>
  );
}

// STARTER_KEYS —— the suggested questions per kind; each names the owner by first name.
type StarterKey = 'starterTakeaway' | 'starterShowsUp' | 'starterChanged' | 'starterRelates';
const STARTER_KEYS: Record<Kind, StarterKey[]> = {
  wiki: ['starterTakeaway', 'starterShowsUp', 'starterChanged'],
  essay: ['starterTakeaway', 'starterRelates'],
  output: ['starterTakeaway', 'starterRelates'],
};

function useStarters(title: string, kind: Kind, owner: string): string[] {
  const t = useTranslations('visitor.askAboutThis');
  const values = { title: title.toLowerCase(), owner };
  return STARTER_KEYS[kind].map((k) => t(k, values));
}

function StarterLink({ text, sep }: { text: string; sep: boolean }) {
  return (
    <span>
      <Link
        href={`/?q=${encodeURIComponent(text)}`}
        className="sm-hit inline-flex items-center font-serif italic text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4 transition-colors text-body"
      >
        &ldquo;{text}&rdquo;
      </Link>
      {sep && <span className="text-(--color-faint) not-italic mx-2">/</span>}
    </span>
  );
}
