// CorpusWidget —— the corpus browser widget: every published corpus entry as a card, and a card
// opens IN PLACE (the page never navigates) — clicking pulls the note's body with the keyless
// fetchWikiLanding and renders it as prose, with a quiet "read in full ↗" to the full reader.
//
// Drop-in: `<CorpusWidget />`. Optional `heading` overrides the section label. Pick WHICH entries and
// their order with either `limit` (a simple cap) or `query` — a small query language: e.g.
// `query="path:math/** sort:title limit:5"` (subtree · sort recent|title · cap). `query` wins.

'use client';

import React, { useEffect, useState } from 'react';
import { applyCorpusQuery, type CorpusCard, type WikiLandingView } from '@standmeet/sdk-core';

import { paragraphsOf, widgetClient } from './client.js';
import { resolveLocale, useT, WidgetLang } from '../i18n.js';

export interface CorpusWidgetProps {
  readonly heading?: string;
  readonly limit?: number;
  readonly query?: string; // the CorpusWidget QL — subtree / sort / limit; overrides `limit`
  readonly lang?: string;  // the page's language: the note pane to reveal AND the widget's own copy; default English
}

// resolveLang —— which language to ask the wiki-landing endpoint for. Explicit prop wins; else the
// language the page declares (<html lang>), else English (resolveLocale). The backend
// picks the matching `[!i18n]` pane, so the preview never shows both languages + radio markup.
// Notes carry only en/zh panes, so every other UI locale reads the English pane.
function resolveLang(explicit?: string): string {
  if (explicit) return explicit;
  return resolveLocale().startsWith('zh') ? 'zh' : 'en'; // zh-HK reads the zh pane too
}

// CorpusWidget —— `lang` reaches the widget's own copy (heading, "reading…") through WidgetLang,
// the same way AgentWidget's does, not only the note pane.
export function CorpusWidget(props: CorpusWidgetProps): React.ReactElement | null {
  return <WidgetLang.Provider value={props.lang}><CorpusList {...props} /></WidgetLang.Provider>;
}

function CorpusList({ heading, limit, query, lang }: CorpusWidgetProps): React.ReactElement | null {
  const t = useT();
  const [cards, setCards] = useState<CorpusCard[]>([]);
  useEffect(() => { widgetClient.fetchCorpusCards().then(setCards).catch(() => undefined); }, []);

  if (cards.length === 0) return null;
  const shown = selectCards(cards, limit, query);
  const noteLang = resolveLang(lang);
  return (
    <section data-testid="corpus-widget" className="w-full">
      <div className="mono smw-t-meta tracking-[0.14em] uppercase text-(--color-faint) mb-6">
        {heading ?? t('corpusHeading')}
      </div>
      {/* Structural layout is INLINE, not Tailwind utilities: a consumer whose Tailwind does not scan
          the SDK (the microsite builder, a third-party embed) never compiles `flex-col`, so `flex`
          alone fell back to flex-direction:row and the cards ran horizontally. A widget must own its
          own layout — inline styles always apply, no matter the consumer's CSS pipeline. */}
      <ol style={{ display: 'flex', flexDirection: 'column', listStyle: 'none', margin: 0, padding: 0 }}>
        {shown.map((c, i) => <CorpusNote key={c.path} card={c} index={i} lang={noteLang} />)}
      </ol>
    </section>
  );
}

// selectCards —— which cards to show: `query` (the QL) wins; else a bare `limit` cap; else all.
function selectCards(
  cards: readonly CorpusCard[], limit: number | undefined, query: string | undefined,
): CorpusCard[] {
  if (query !== undefined && query !== '') return applyCorpusQuery(cards, query);
  return typeof limit === 'number' ? cards.slice(0, limit) : [...cards];
}

function CorpusNote({ card, index, lang }: { card: CorpusCard; index: number; lang: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [paras, setParas] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && paras === null && !loading) {
      setLoading(true);
      widgetClient.fetchWikiLanding(card.path, lang)
        .then((v: WikiLandingView | null) => setParas(v ? paragraphsOf(v.body, 4) : []))
        .catch(() => setParas([]))
        .finally(() => setLoading(false));
    }
  };

  return (
    <li className={index === 0 ? 'py-6' : 'py-6 border-t border-(--color-rule)'}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        data-testid={`corpus-widget-card-${card.path}`}
        className="smw-card-toggle group block w-full text-left"
      >
        <div className="flex items-baseline gap-3">
          <span className="mono smw-t-meta text-(--color-faint) shrink-0 tabular-nums">
            {String(index + 1).padStart(2, '0')}
          </span>
          <p className="font-serif text-(--color-ink) group-hover:underline underline-offset-4 transition-colors smw-t-lead font-medium tracking-[-0.006em]">
            {/* The one disclosure marker: smc-g-more after the title, ▸ / ▾ from the button's aria-expanded. */}
            <span className="smc-g-more">{card.title}</span>
          </p>
        </div>
        {/* The excerpt and the opened body start on the row's left edge, under the number: an indent
            under the title would start them on no column line of the page. */}
        {card.excerpt !== '' && !open && (
          <p className="mt-2 text-(--color-muted) smw-t-body max-w-[42ch]">
            {card.excerpt}
          </p>
        )}
      </button>
      {open && (
        <div data-testid={`corpus-widget-body-${card.path}`} className="mt-4">
          {loading && paras === null && (
            <p className="mono smw-t-meta text-(--color-faint)">{t('corpusReading')}</p>
          )}
          {paras !== null && paras.map((p, i) => (
            <p key={i} className="text-(--color-ink) smw-t-body mb-3 max-w-[54ch]">
              {p}
            </p>
          ))}
          <a
            href={`/wiki/${card.path}`}
            className="smw-corpus-open smc-g-next mono smw-t-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2 hover:tracking-[0.2em] motion-safe:transition-[letter-spacing] mt-1"
          >
            {t('corpusOpen')}
          </a>
        </div>
      )}
    </li>
  );
}
