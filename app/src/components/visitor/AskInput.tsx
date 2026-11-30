// AskInput —— the follow-up box of AskAboutThis. Its own client component because it carries a
// keydown handler (Tab fills the first suggested question), and AskAboutThis renders on the server:
// on the output landing an event handler in the server tree threw "Event handlers cannot be passed
// to Client Component props" and took the whole page down (integration-corpus-pipeline, 2026-11-25).
// Everything else about the form stays a plain GET form that works without JavaScript.

'use client';

import { fillFirstStarterOnTab } from '@/components/visitor/ask-starter-tab';

// id —— the field's id; the row's visible header is its <label htmlFor> (WCAG 2.5.3: the name is
// the visible words, not a copied aria-label).
export function AskInput({ id, placeholder, firstStarter, className }: {
  id: string; placeholder: string; firstStarter?: string; className: string;
}) {
  return (
    <input
      id={id}
      type="text"
      name="q"
      placeholder={placeholder}
      className={className}
      autoComplete="off"
      onKeyDown={fillFirstStarterOnTab(firstStarter)}
    />
  );
}
