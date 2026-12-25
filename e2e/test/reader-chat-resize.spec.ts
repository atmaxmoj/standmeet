// reader-chat-resize.spec.ts —— the chat beside an article is as wide as the reader makes it.
//
// Owner, 2026-12-25, over a screenshot of the rail with a paragraph and a diagram squeezed into it:
// "I want to be able to drag this, and have what is in the chat reflow with it". The rail was a
// fixed 380px. Contract: dragging its left edge changes the width and the text reflows; the article
// makes room and is never covered; the width survives a reload; the keyboard and a double-click do
// the same without a drag; a window with no rail has no handle.

import { test, expect } from '@/fixtures/test';
import type { Locator, Page } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { execSQL, findSetupToken, resetInstance } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { scriptMockReplyText } from '@/fixtures/mock-llm-script';
import { openReader } from '@/fixtures/navigate';
import { createProvider } from '@/fixtures/providers';

const OWNER = {
  email: 'resize@example.com', password: 'correct-horse-battery-staple',
  handle: 'resizeowner', fullName: 'Resize Owner',
};
const SLUG = 'wide-enough';
const ANSWER = `${'A sentence that wraps in a narrow column and runs on in a wide one. '.repeat(12)}

\`\`\`mermaid
graph LR; Input-->Weights; Weights-->Answer; Answer-->Check; Check-->Weights
\`\`\``;
const DRAG = 260;

test.describe('the reader chat rail can be resized', () => {
  test.use({ viewport: { width: 1900, height: 1000 } });

  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), OWNER);
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    const pub = await createProvider(request, csrf, {
      label: 'public', provider: 'deepseek', endpoint: 'http://llm-gateway:9300',
      model: 'model-public', key: 'sk-public',
    });
    execSQL(`UPDATE roles SET provider_id='${pub.id}' WHERE name='public'`);
    const token = await createAPIToken(request, csrf, 'resize');
    const sid = await initMCP(request, token);
    await callTool(request, token, sid, 'writing_create', {
      slug: SLUG, title: 'Wide enough', excerpt: 'x', tags: [], publish: true,
      body_md: 'A paragraph of the essay that has to stay readable. '.repeat(40),
    });
    await request.dispose();
  });

  test('drag the edge: the answer reflows, the article makes room, a reload keeps it', async ({ page }) => {
    await openReader(page, `/writings/${SLUG}`);
    const rail = page.getByTestId('reader-chat');
    await ask(page, rail);
    const answer = rail.getByTestId('answer-body');
    const before = { rail: await width(rail), text: await answer.locator('p').first().boundingBox() };
    await page.screenshot({ path: 'manual-runs/chat-resize-before.png' });

    await dragEdge(page, DRAG);
    expect(await width(rail), 'as wide as it was dragged').toBeCloseTo(before.rail + DRAG, -1);
    const after = await answer.locator('p').first().boundingBox();
    expect(after!.height, 'the same text takes fewer lines').toBeLessThan(before.text!.height * 0.75);
    await expectNothingCovered(page);
    await page.screenshot({ path: 'manual-runs/chat-resize-after.png' });

    const kept = await width(rail);
    await page.reload();
    await expect.poll(() => width(rail), 'the width survives a reload').toBe(kept);
  });

  test('it stops before the article is unreadable, and before the chat is', async ({ page }) => {
    await openReader(page, `/writings/${SLUG}`);
    const rail = page.getByTestId('reader-chat');
    await dragEdge(page, 1500);
    await expectNothingCovered(page);
    const article = await page.getByTestId('writing-article-body').boundingBox();
    expect(article!.width, 'the article keeps a readable column').toBeGreaterThan(500);
    await dragEdge(page, -1500);
    expect(await width(rail), 'the chat keeps a readable column').toBeGreaterThanOrEqual(280);
  });

  test('arrow keys resize it; a double-click goes wide and comes back', async ({ page }) => {
    await openReader(page, `/writings/${SLUG}`);
    const rail = page.getByTestId('reader-chat');
    const usual = await width(rail);
    const handle = page.getByRole('separator', { name: /chat width/i });
    await handle.dblclick();
    expect(await width(rail)).toBeGreaterThan(usual + 100);
    await handle.dblclick();
    expect(await width(rail), 'the usual width again').toBe(usual);
    await handle.focus();
    await page.keyboard.press('ArrowLeft');
    expect(await width(rail)).toBeGreaterThan(usual);
    await page.keyboard.press('ArrowRight');
    expect(await width(rail)).toBe(usual);
  });

  test('a window where the chat is a bottom bar has no handle', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openReader(page, `/writings/${SLUG}`);
    await expect(page.getByTestId('reader-chat')).toBeVisible();
    await expect(page.getByTestId('reader-chat-resize')).toBeHidden();
  });
});

async function ask(page: Page, rail: Locator): Promise<void> {
  const tag = await scriptMockReplyText(page.request, ANSWER);
  await rail.getByTestId('chat-input-field').fill(`go on${tag}`);
  await rail.getByTestId('chat-input-field').press('Enter');
  await expect(rail.getByTestId('answer-body').locator('svg').first()).toBeVisible({ timeout: 30_000 });
}

async function width(el: Locator): Promise<number> {
  return Math.round((await el.boundingBox())!.width);
}

// dragEdge —— take the rail's left edge and move it `by` pixels to the left.
async function dragEdge(page: Page, by: number): Promise<void> {
  const box = (await page.getByTestId('reader-chat-resize').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + 200];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - by / 2, y, { steps: 5 });
  await page.mouse.move(x - by, y, { steps: 5 });
  await page.mouse.up();
}

async function expectNothingCovered(page: Page): Promise<void> {
  const rail = (await page.getByTestId('reader-chat').boundingBox())!;
  const tree = (await page.getByTestId('wiki-toc').boundingBox())!;
  // Every part of the page, not only the paragraphs: the cover kept its width and slid under the chat.
  const parts = page.getByTestId('writing-page').locator('*').filter({ visible: true });
  const edges = await parts.evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return { what: `${el.tagName}.${el.className}`, left: r.left, right: r.right };
  }).filter((e) => e.right > e.left)); // display: contents has no box of its own
  expect(edges.length).toBeGreaterThan(5);
  expect(edges.filter((e) => e.right > rail.x + 1), 'nothing reaches under the chat').toEqual([]);
  expect(edges.filter((e) => e.left < tree.x + tree.width - 1), 'nor under the tree').toEqual([]);
}
