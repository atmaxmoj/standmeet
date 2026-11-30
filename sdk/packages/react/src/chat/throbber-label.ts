// throbber-label —— tool_started → human-readable progress copy.
//
// Design: the backend registers a progress_label ("searching corpus" /
// "booking meeting" / ...) for each tool — that's the throbber's
// **default** copy. The corpus-reading family (corpus_read /
// corpus_search) adds **which document it's reading** (path / query) on
// top of that, plus a rotating verb, so a long turn's wait feels
// informative (owner: "show what it's actually reading — verb +
// document"). Other tools (calendar / skill / ext) use the backend label
// directly, keeping the already-good per-tool copy they came with.
//
// P-i18n: the SDK's own words are catalog keys (`tools.*`), rendered in the page's language by the
// throbber view (throbberParts). `throbberLabel` keeps the English line for the public
// useChatSession `tool.label` field, which microsites already read as a string.

import { translate, type MessageKey } from '../i18n.js';

// The visitor sees what is being read by its name, not its path: "reading “the wall on day one”",
// never "reading writings/the-wall-on-day-one" (a path is the owner's filing, noise to a visitor).
const READ_VERBS = ['tools.reading', 'tools.opening', 'tools.checking'] as const;

// ThrobberParts —— a catalog key with its values, or the backend's own label as it came.
export type ThrobberParts = { key: MessageKey; vars: Record<string, string> } | { text: string };

// titleOf —— a path's last part, read as words: "projects/onboarding-without-the-wall" → "onboarding
// without the wall".
function titleOf(path: string): string {
  return (path.split('/').filter((s) => s !== '').at(-1) ?? path).replace(/[-_]+/g, ' ');
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function readStr(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

type Formatter = (args: Record<string, unknown>, idx: number) => ThrobberParts;

// Enhanced formatters that add the document, only for the corpus-reading
// family; a hit here overrides the backend label.
const FORMATTERS: Record<string, Formatter> = {
  corpus_read: (a, i): ThrobberParts => {
    const p = readStr(a['path']);
    return p
      ? { key: READ_VERBS[i % READ_VERBS.length]!, vars: { title: titleOf(p) } }
      : { key: 'tools.readingNote', vars: {} };
  },
  corpus_search: (a): ThrobberParts => {
    const q = readStr(a['query']);
    return q ? { key: 'tools.lookingFor', vars: { q } } : { key: 'tools.lookingNotes', vars: {} };
  },
};

// throbberParts —— name + args + backend progressLabel (+ an index for
// verb rotation). The corpus-reading family gets the document-enhanced
// copy; otherwise falls back to the backend label; failing that, a
// generic fallback.
export function throbberParts(
  name: string, args: unknown, progressLabel: string | undefined, idx: number,
): ThrobberParts {
  const fmt = FORMATTERS[name];
  if (fmt) {
    return fmt(isRecord(args) ? args : {}, idx);
  }
  if (progressLabel !== undefined && progressLabel !== '') {
    return { text: progressLabel };
  }
  return { key: 'tools.checkingSomething', vars: {} };
}

// throbberText —— the parts in one locale.
export function throbberText(parts: ThrobberParts, t: (key: MessageKey, vars?: Record<string, string>) => string): string {
  return 'text' in parts ? parts.text : t(parts.key, parts.vars);
}

// throbberLabel —— the English line (the public `tool.label`).
export function throbberLabel(
  name: string, args: unknown, progressLabel: string | undefined, idx: number,
): string {
  return throbberText(throbberParts(name, args, progressLabel, idx), (k, v) => translate('en', k, v));
}
