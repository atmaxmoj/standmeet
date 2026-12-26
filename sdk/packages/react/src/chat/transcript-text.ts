// transcript-text —— the conversation as text to paste to someone: each question and its answer, in
// order. An answer keeps its Markdown; the vault's own link syntax goes, as it does on the page.

import type { Dialog } from './dialog-stream.js';
import { stripVaultLinks } from './markdown-vault-links.js';

export interface Speakers { you: string; ai: string }

// hasAnswer —— the turn has words of the AI's own. A turn still running, or one that is only an error
// line, is not part of what the visitor shares.
function hasAnswer(d: Dialog): boolean {
  const onlyAnError = d.failed && d.answer.notice === undefined;
  return !d.pending && !onlyAnError && d.answer.paras.length > 0;
}

function proseOf(para: string): string {
  return /^(```|~~~)/.test(para) ? para : stripVaultLinks(para);
}

// asked —— a question that starts with a quote starts on its own line, so it still reads as a quote.
function asked(q: string): string {
  return q.startsWith('>') ? `\n${q}` : ` ${q}`;
}

export function transcriptText(dialogs: readonly Dialog[], who: Speakers): string {
  return dialogs
    .filter(hasAnswer)
    .map((d) => `${who.you}:${asked(d.q)}\n\n${who.ai}: ${d.answer.paras.map(proseOf).join('\n\n')}`)
    .join('\n\n');
}
