// passage —— the words a reader selected in the text beside the chat, and where they are on screen
// (docs/design/ask-selection.md). Reads the DOM only; AskSelection.tsx draws the button.

// MAX_PASSAGE —— a longer selection is cut: the agent knows which page the reader is on and can open it.
const MAX_PASSAGE = 2000;

export interface Passage {
  readonly text: string;
  readonly range: Range;
}

// selectedPassage —— the selection, when it starts inside an element matching `from`; null otherwise.
// One that runs past that element ends with it: a triple click on the last paragraph ends in the block
// after it.
export function selectedPassage(from: string): Passage | null {
  const sel = document.getSelection();
  if (sel === null || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0).cloneRange();
  const region = elementOf(range.startContainer)?.closest(from) ?? null;
  if (region === null) return null;
  if (!region.contains(range.endContainer)) range.setEnd(region, region.childNodes.length);
  const text = passageText(range);
  return text === '' ? null : { text, range };
}

function elementOf(node: Node): Element | null {
  return node instanceof Element ? node : node.parentElement;
}

const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, pre, tr, blockquote, figcaption';

// passageText —— the range as text: a blank line between blocks, a formula as its TeX source (its
// drawn form holds every symbol twice), nothing from pictures and buttons.
function passageText(range: Range): string {
  const whole = range.cloneRange();
  const [first, last] = [formulaOf(range.startContainer), formulaOf(range.endContainer)];
  if (first !== null) whole.setStartBefore(first);
  if (last !== null) whole.setEndAfter(last);
  const part = whole.cloneContents();
  part.querySelectorAll('.katex').forEach((el) => { el.replaceWith(texOf(el)); });
  part.querySelectorAll('svg, style, button').forEach((el) => { el.remove(); });
  part.querySelectorAll('br').forEach((el) => { el.replaceWith('\n'); });
  part.querySelectorAll('td, th').forEach((el) => { el.append(' '); });
  part.querySelectorAll(BLOCKS).forEach((el) => { el.append('\n\n'); });
  const text = (part.textContent ?? '').replace(/[ \t]*\n\s*\n/g, '\n\n').trim();
  return text.length > MAX_PASSAGE ? `${text.slice(0, MAX_PASSAGE)}…` : text;
}

function formulaOf(node: Node): Element | null {
  return elementOf(node)?.closest('.katex') ?? null;
}

function texOf(formula: Element): string {
  const tex = formula.querySelector('annotation')?.textContent ?? '';
  const mark = formula.parentElement?.classList.contains('katex-display') === true ? '$$' : '$';
  return `${mark}${tex}${mark}`;
}

// GAP / HEIGHT —— the button's distance from the text and its height (chat.css .smc-ask-selection).
const GAP = 8;
const HEIGHT = 36;

export interface Spot { readonly x: number; readonly y: number }

// spotFor —— where the button stands for a mouse: under the end of the passage, else above its start,
// else at the bottom of what shows. null while none of the passage shows. `chat` is the box that may
// lie over the text (the narrow reader's bar).
export function spotFor(range: Range, chat: Element | null): Spot | null {
  const lines = [...range.getClientRects()].filter((r) => r.width > 0);
  const [start, end] = [lines[0], lines.at(-1)];
  if (start === undefined || end === undefined) return null;
  const view = viewOf(range, chat);
  if (end.bottom <= view.top || start.top >= view.bottom) return null;
  const x = end.right;
  if (end.bottom + 2 * GAP + HEIGHT <= view.bottom) return { x, y: end.bottom + GAP };
  if (start.top - GAP - HEIGHT >= view.top) return { x, y: start.top - GAP - HEIGHT };
  return { x, y: view.bottom - GAP - HEIGHT };
}

// viewOf —— the part of the window the text can show in: its own scroller, down to the chat when that
// lies under the text.
function viewOf(range: Range, chat: Element | null): { top: number; bottom: number } {
  const text = range.getBoundingClientRect();
  const box = scrollerOf(range.startContainer)?.getBoundingClientRect();
  const over = chat?.getBoundingClientRect();
  const covers = over !== undefined && over.left < text.right && over.right > text.left;
  return {
    top: Math.max(0, box?.top ?? 0),
    bottom: Math.min(window.innerHeight, box?.bottom ?? Infinity, covers ? over.top : Infinity),
  };
}

function scrollerOf(node: Node): Element | null {
  let el = elementOf(node);
  while (el !== null && !/auto|scroll/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
  return el === document.body || el === document.documentElement ? null : el;
}
