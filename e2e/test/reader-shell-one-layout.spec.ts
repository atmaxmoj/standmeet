// reader-shell-one-layout.spec.ts —— every reading surface wears the wiki's shell: the left tree where
// it has one, and the ask-the-AI chat as the right rail on a wide screen.
//
// The bug (owner, 2026-11-30: "这个应该在右边吧，麻烦把所有文章的界面统一一下"): /wiki had the shell
// (tree + right-rail chat), while an essay and a finished piece ended in an old follow-up form under
// the body plus a floating dock, and the essay index drew its own tree column. Three layouts for one
// kind of page.
//
// RED before the fix: /writings, /writings/<slug> and /output/<path> had no reader-chat rail, and the
// two articles still carried the ask-about-this form.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext, Page, Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { publishEntry, seedPublicWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { initMCP, callTool } from '@/fixtures/mcp';
import { openReader } from '@/fixtures/navigate';
import { openInteractiveVisitor } from '@/fixtures/visitor-browser';

const OWNER = {
  email: 'shell@example.com', password: 'correct-horse-battery-staple',
  handle: 'shellowner', fullName: 'Shell Owner',
};
const BACKEND = process.env['BACKEND_URL'] ?? 'http://localhost:8000';
const WIDE = { width: 1800, height: 1000 };
const ESSAY = 'one-shell-essay';
const OUTPUT_TITLE = 'One Shell Output';
const OUTPUT_PATH = 'one-shell-output';

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('reading surfaces share the wiki shell', () => {
  let wikiPath = '';

  test.beforeAll(async ({ playwright }: { playwright: Playwright }) => {
    test.setTimeout(120_000);
    wikiPath = await seed(playwright);
  });

  const pages: Array<[string, () => string, boolean]> = [
    ['wiki note', () => `/wiki/${wikiPath}`, true],
    ['essay', () => `/writings/${ESSAY}`, true],
    ['essay index', () => '/writings', true],
    ['finished piece', () => `/output/${OUTPUT_PATH}`, false],
  ];

  for (const [name, path, hasTree] of pages) {
    test(`${name}: the chat is the right rail, no follow-up form under the body`, async ({ browser }) => {
      test.setTimeout(45_000);
      const page = await (await browser.newContext({ viewport: WIDE })).newPage();
      await openReader(page, path());
      await expectRightRail(page);
      await expect(page.getByTestId('ask-about-this'), 'the old follow-up form is gone').toHaveCount(0);
      await expect(page.getByTestId('wiki-toc'), 'the left tree rail').toHaveCount(hasTree ? 1 : 0);
      await page.context().close();
    });
  }

  // Owner, 2026-12-25: selecting text on a wide screen sent the essay down half a screen a move. The
  // scroller's bottom padding counted the rail's whole height as a bar that covers the text.
  for (const viewport of [WIDE, { width: 1280, height: 900 }]) {
    test(`selecting text leaves the essay where it is (${viewport.width}px)`, async ({ playwright }) => {
      const visitor = await openInteractiveVisitor(playwright);
      const page = await visitor.visit(`/writings/${ESSAY}`);
      await page.setViewportSize(viewport);
      await expect(page.getByTestId('consent-banner'), 'not answered yet').toBeVisible();
      await expectSelectionStaysPut(page);
      await visitor.dispose();
    });
  }
});

// expectSelectionStaysPut —— drag over two paragraphs in the middle of the screen, as a hand does.
async function expectSelectionStaysPut(page: Page): Promise<void> {
  const scroller = page.getByTestId('wiki-scroll');
  const from = page.getByText('Paragraph 20 of the essay', { exact: false });
  await from.evaluate((p) => { p.scrollIntoView({ block: 'center' }); });
  const before = await scroller.evaluate((el) => el.scrollTop);
  const box = (await from.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 60, { steps: 10 });
  await page.mouse.up();
  expect(await page.evaluate(() => String(getSelection())), 'text is selected').toContain('of the essay');
  expect(await scroller.evaluate((el) => el.scrollTop), 'the essay did not move').toBe(before);
}

// expectRightRail —— one chat box, standing in the right margin from near the top of the reading area
// to the bottom of the window (the wiki's rail), not a bar under the body.
async function expectRightRail(page: Page): Promise<void> {
  const chat = page.getByTestId('reader-chat');
  await expect(chat, 'exactly one reader chat').toHaveCount(1);
  await expect(chat).toBeVisible({ timeout: 10_000 });
  const box = await chat.boundingBox();
  expect(box, 'the chat has a box').not.toBeNull();
  expect(box!.x, 'it stands in the right margin').toBeGreaterThan(WIDE.width - 450);
  expect(box!.y, 'it starts near the top of the reading area').toBeLessThan(WIDE.height * 0.3);
  expect(box!.y + box!.height, 'it reaches the bottom of the window').toBeGreaterThan(WIDE.height - 20);
}

async function seed(playwright: Playwright): Promise<string> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), OWNER);
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const token = await createAPIToken(request, csrf, 'shell-seed');
  const sid = await initMCP(request, token);
  const { wikiID } = await seedPublicWiki(request, token, sid, {
    body: 'A note read in the shared shell.', title: 'Shell Note',
  });
  await publishEntry(request, token, sid, { genre: 'wiki', id: wikiID, excerpt: 'shell.' });
  await callTool(request, token, sid, 'writing_create', {
    slug: ESSAY, title: 'One Shell Essay', excerpt: 'An essay in the shared shell.',
    body_md: Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} of the essay, read in the same shell as a note.`).join('\n\n'),
    tags: ['shell'], publish: true,
  });
  await seedOutput(request, token, sid);
  const path = await wikiRootPath(request, wikiID);
  await request.dispose();
  return path;
}

async function seedOutput(request: APIRequestContext, token: string, sid: string): Promise<void> {
  const raw = await callTool<{ id: string }>(request, token, sid, 'corpus.create',
    { genre: 'raw', body: 'A finished piece read in the shared shell.', source: 'mcp:e2e', tags: [] });
  const wiki = await callTool<{ id: string }>(request, token, sid, 'corpus.promote',
    { genre: 'raw', id: raw.id, title: OUTPUT_TITLE, tags: [] });
  const out = await callTool<{ id: string }>(request, token, sid, 'corpus.promote',
    { genre: 'wiki', id: wiki.id, title: OUTPUT_TITLE, tags: [] });
  await publishEntry(request, token, sid, { genre: 'output', id: out.id });
}

async function wikiRootPath(request: APIRequestContext, wikiID: string): Promise<string> {
  const res = await request.get(`${BACKEND}/api/v1/wiki-tree`);
  const body = await res.json() as { nodes: Array<{ id: string; path: string }> };
  return body.nodes.find((n) => n.id === wikiID)?.path ?? '';
}
