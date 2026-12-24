// writing-large-body.spec.ts —— a long essay is stored, built and read back whole.
//
// The owner, 2026-12-24: "有些essay64kb不够，扩容一下吧，1m吧". The 64 KiB limit was the limit on
// one source file of a microsite page (an essay written as a page). A file of about 1 MB must be
// accepted, built and served; a file over the new limit is refused with the limit in the message.
//
// A writing and a wiki entry never had the limit; the last group holds that true.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { publishPage } from '@/fixtures/microsite-rig';
import { openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'largebody@example.com', password: 'correct-horse-battery-staple',
  handle: 'largebody', fullName: 'Large Body Owner',
};

const PARAGRAPH = `${'A sentence of an essay that goes on for a while. '.repeat(20)}\n\n`;
const TAIL = 'the-last-words-of-the-essay';
// About 900 KB of prose with a marker at the very end: a text that is cut loses it.
const ESSAY = `${PARAGRAPH.repeat(Math.ceil(900_000 / PARAGRAPH.length))}${TAIL}`;
const MIB = 1024 * 1024;

// A page whose source is the essay: the text is a string in the file, and the page shows its end.
const pageSource = (text: string): string =>
  `const ESSAY = ${JSON.stringify(text)};\n` +
  'export default function App() {\n' +
  '  return <main><p data-testid="essay-end">{ESSAY.slice(-27)}</p></main>;\n' +
  '}\n';

let api: APIRequestContext;
let csrf = '';
let token = '';
let sid = '';

const tool = <T>(name: string, args: Record<string, unknown>): Promise<T> =>
  callTool<T>(api, token, sid, name, args);

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ playwright }) => {
  resetInstance();
  api = await playwright.request.newContext();
  await claim(api, findSetupToken(), OWNER);
  ({ csrf } = await loginAPI(api, OWNER.email, OWNER.password));
  token = await createAPIToken(api, csrf, 'large-body');
  sid = await initMCP(api, token);
});

test.afterAll(async () => { await api.dispose(); });

test.describe('a long essay as a microsite page · one file of about 1 MB', () => {
  test('the file is accepted, built, and the page shows its last words', async ({ page }) => {
    const source = pageSource(ESSAY);
    expect(source.length, 'far over the old 64 KiB').toBeGreaterThan(900_000);

    await publishPage(api, csrf, 'long-essay', source);

    await openReader(page, '/p/long-essay');
    await expect(page.getByTestId('essay-end')).toHaveText(TAIL);
  });

  test('a file over 1 MiB is refused, and the refusal states the limit', async () => {
    await tool('microsite.create', { slug: 'too-long', title: 'Too Long' });

    const err = await tool('microsite.write_file', {
      slug: 'too-long', path: 'App.tsx', content: 'x'.repeat(MIB + 1),
    }).then(() => '', (e: Error) => e.message);

    expect(err).toMatch(/file too large/i);
    expect(err).toContain(String(MIB));
  });
});

test.describe('a long essay as a writing and as a wiki entry', () => {
  test('a writing is stored and read back whole', async () => {
    const made = await tool<{ writing_id: string }>('writing_create', {
      slug: 'a-long-essay', title: 'A Long Essay', excerpt: 'Long.', body_md: ESSAY, tags: [], publish: true,
    });
    expect(made.writing_id).not.toBe('');

    const { items } = await tool<{ items: { slug: string; body_md?: string }[] }>('writings.list', {});
    const stored = items.find((w) => w.slug === 'a-long-essay');
    expect(stored?.body_md?.length, 'every character is stored').toBe(ESSAY.length);
  });

  test('a wiki entry is stored and read back whole', async () => {
    const made = await tool<{ id: string }>('corpus.create', { genre: 'wiki', title: 'A Long Note', body: ESSAY });

    const got = await tool<{ body: string }>('corpus.get', { genre: 'wiki', id: made.id });
    expect(got.body.length).toBe(ESSAY.length);
    expect(got.body.endsWith(TAIL)).toBe(true);
  });
});
