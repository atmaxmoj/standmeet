// rehype-toc.test.ts —— the shapes of `[toc]` the browser spec (toc-declared.spec.ts) does not drive.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { ChatMarkdown } from '../chat/markdown.js';
import { headingId } from './heading-id.js';

const html = (source: string, toc = true) =>
  renderToStaticMarkup(createElement(ChatMarkdown, { source, toc, variant: 'article' }));
const entries = (out: string) => [...out.matchAll(/<li class="smt-entry"[^>]*><a href="([^"]*)">(.*?)<\/a><\/li>/g)]
  .map((m) => [m[1], m[2]]);

describe('[toc] in Markdown', () => {
  test('a note with no [toc] renders as it did', () => {
    expect(html('## A\n\ntext')).toBe(html('## A\n\ntext', false));
    expect(html('## A\n\ntext')).not.toContain('id=');
  });

  test('only a line of its own declares; code and prose keep the text', () => {
    for (const source of ['```\n[toc]\n```\n\n## A', 'write [toc] here\n\n## A', '**x** [toc]\n\n## A']) {
      expect(html(source)).toContain('[toc]');
      expect(html(source)).not.toContain('smt-toc');
    }
  });

  test('the line may touch the text around it', () => {
    const out = html('**before**\n[TOC]\nafter\n\n## A');
    expect(out).toMatch(/<p><strong>before<\/strong><\/p><nav .*<\/nav><p>after<\/p>/s);
  });

  test('two languages in one document share no id and list only their own', () => {
    const block = (lang: string, title: string) => `> [!lang] ${lang}\n>\n> [toc]\n>\n> ## ${title}\n`;
    const out = html(`${block('en', 'Same')}\ntext\n\n${block('zh', 'Same')}`);
    expect(entries(out)).toEqual([['#sec-same', 'Same'], ['#sec-same-2', 'Same']]);
    const ids = [...out.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('a link in a title is not a link inside a link; a formula is drawn in both places', () => {
    const out = html('[toc]\n\n## See [this](/x)\n\n## The $x^2$ term');
    expect(entries(out)[0]).toEqual(['#sec-see-this', 'See this']);
    expect(out.match(/class="katex"/g)).toHaveLength(2);
  });

  test('where no list is drawn the line is gone', () => {
    const out = html('[toc]\n\ntext\n\n## A', false);
    expect(out.replaceAll('\n', '')).toBe(html('text\n\n## A', false).replaceAll('\n', ''));
  });
});

test('a heading id: any script, never empty, never repeated', () => {
  const taken = new Set<string>();
  expect(['Why?', 'why', '第二部分：可用性', '—', 'हिन्दी'].map((t) => headingId(t, taken)))
    .toEqual(['sec-why', 'sec-why-2', 'sec-第二部分-可用性', 'sec-section', 'sec-हिन्दी']);
});
