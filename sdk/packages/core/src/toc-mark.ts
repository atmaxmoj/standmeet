// toc-mark.ts —— `[toc]` alone on a line: the author's request for a table of contents
// (docs/design/toc.md). A surface that shows text without drawing one drops the line.

// The line may sit in quotes: a bilingual note's language block is two quotes deep.
const TOC_LINE = /^[ \t>]*\[toc\][ \t]*$/gim;

export function withoutTocMark(markdown: string): string {
  return markdown.replace(TOC_LINE, '');
}
