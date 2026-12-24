// reader-scroll-restore.spec.ts —— a reload keeps the reader where they were.
//
// The owner, 2026-12-24: "文章刷新的时候，他不会记住我的位置，总会把我送回到头上". The reader shell is
// a fixed frame and the article scrolls inside it, so the browser's own scroll restoration (which
// is for the window) has nothing to restore. A reader half way down a long essay who reloads must
// still be half way down; a different article must still open at its top.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { openReader } from '@/fixtures/navigate';
import { openSession, tool, type Session } from '@/fixtures/rules';

const OWNER = {
  email: 'scrollkeep@example.com', password: 'correct-horse-battery-staple',
  handle: 'scrollkeep', fullName: 'Scroll Keep Owner',
};

const PARAGRAPHS = 120;
const EXCERPT = 'A long read.';
// Each paragraph is a few lines tall and ends with its own marker, so "where the reader is" is a
// paragraph a test can name.
const essay = (name: string): string => Array.from({ length: PARAGRAPHS }, (_, i) =>
  `${'A line of the essay that fills the column and then some more words. '.repeat(4)}${name}-mark-${i + 1}.`,
).join('\n\n');

let api: APIRequestContext;
let s: Session;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ playwright }) => {
  api = await playwright.request.newContext();
  s = await openSession(api, OWNER);
  for (const slug of ['long-read', 'other-read']) {
    await tool(s, 'writing_create', {
      slug, title: slug, excerpt: EXCERPT, body_md: essay(slug), tags: [], publish: true,
    });
  }
});

test.afterAll(async () => { await api.dispose(); });

test.describe('reader · a reload keeps the place', () => {
  test('half way down a long essay, a reload shows the same paragraph', async ({ page }) => {
    await openReader(page, '/writings/long-read');
    // The essay opens on its cover, which carries the excerpt: that is "the top".
    const top = page.getByText(EXCERPT).first();
    const middle = page.getByText('long-read-mark-60.', { exact: false });
    await expect(top).toBeInViewport();

    await middle.scrollIntoViewIfNeeded();
    await expect(middle).toBeInViewport();
    await expect(top).not.toBeInViewport();

    await page.reload();

    await expect(middle, 'the reader is where they were').toBeInViewport();
    await expect(top, 'not sent back to the top').not.toBeInViewport();
  });

  test('another essay opens at its top', async ({ page }) => {
    await openReader(page, '/writings/long-read');
    await page.getByText('long-read-mark-60.', { exact: false }).scrollIntoViewIfNeeded();

    await openReader(page, '/writings/other-read');

    await expect(page.getByText(EXCERPT).first()).toBeInViewport();
    await expect(page.getByText('other-read-mark-60.', { exact: false })).not.toBeInViewport();
  });
});
