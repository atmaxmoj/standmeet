// integration-writing-chat-flow.spec.ts -- writings → chat integration:
// owner publishes writing -> visitor sees it -> AskAboutThis -> ChatRoom auto-asks the
// carried question on the owner's public model -> the answer lands.
//
// User story:
//   owner posts a writing -> visitor opens the article -> clicks the AskAboutThis
//   starter -> /?q=... -> root consumes it (no session) and, since dc8df6b70, answers it on
//   the owner's public model in the home page's chat (the /gate hand-off with a code is the
//   fallback only when that model can't serve; the coded chain is coded-ask-continues).

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext, Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { createRole } from '@/fixtures/roles';
import { seedPublicWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'writingchat@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'writingchat',
  fullName: 'Writing Chat Owner',
};

const CODE = 'WRITINGCHAT-1';

test.describe('writing → chat flow integration', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  // Since dc8df6b70 a codeless visitor's ?q= is answered on the owner's public model right on the
  // home page; the /gate hand-off (and a code) is only the fallback when that model cannot serve.
  test('visitor reads writing → AskAboutThis → 首页 auto-ask on the public model → answer',
    async ({ page }) => {
      await openReader(page, '/writings/writing-chat-test');
      await expect(page.getByTestId('writing-article-title'))
        .toHaveText('Writing Chat Test');

      // Click AskAboutThis starter
      const starter = page.locator('a[href^="/?q="]').first();
      await expect(starter).toBeVisible({ timeout: 5_000 });
      const href = await starter.getAttribute('href');
      const question = new URL(href!, 'http://x').searchParams.get('q')!;
      await starter.click();

      // A no-session visitor: root consumes ?q= and ChatRoom auto-asks it in public mode.
      await expect(page).toHaveURL((u) => u.pathname === '/', { timeout: 5_000 });
      const room = page.getByTestId('chatroom');
      await expect(room).toContainText(question, { timeout: 10_000 });
      await expect(room.getByTestId('answer-body')).toBeVisible({ timeout: 20_000 });
    });

  // owner 2026-10-30: on the empty follow-up box, Tab fills the first suggested question; with
  // text typed, Tab keeps its default (move focus) and must not overwrite what the visitor wrote.
  test('AskAboutThis: Tab fills the first starter only while the box is empty',
    async ({ page }) => {
      await openReader(page, '/writings/writing-chat-test');
      const input = page.locator('[data-testid="article-ask-form"] input[name="q"]');
      const firstStarter = page.locator('a[href^="/?q="]').first();
      const href = await firstStarter.getAttribute('href');
      const expected = decodeURIComponent(new URL(href!, 'http://x').searchParams.get('q')!);

      // empty box + Tab → fills the first starter
      await input.focus();
      await page.keyboard.press('Tab');
      await expect(input).toHaveValue(expected);

      // typed text + Tab → default (focus moves), the typed text is left intact
      await input.fill('my own question');
      await page.keyboard.press('Tab');
      await expect(input).toHaveValue('my own question');
    });
});

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  await seedContent(request);
  await request.dispose();
}

async function seedContent(request: APIRequestContext): Promise<void> {
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  // The gate code carries a role that can read the corpus, so the answer after
  // entering can cite the wiki.
  const role = await createRole(request, csrf, {
    name: 'full', description: 'wiki://**', corpus_uris: ['wiki://**'],
  });
  await createCode(request, csrf, { code: CODE, label: 'writingchat', assumed_role_id: role.id });
  const token = await createAPIToken(request, csrf, 'writingchat-seed');
  const sid = await initMCP(request, token);
  await seedPublicWiki(request, token, sid, {
    body: 'writingchat owner builds amazing things.',
    title: 'WritingChat Intro',
  });
  await callTool(request, token, sid, 'writing_create', {
    slug: 'writing-chat-test',
    title: 'Writing Chat Test',
    excerpt: 'A writing to test writing-to-chat flow.',
    body_md: 'This writing explores the writing to chat integration.',
    cover_headline: 'writing.', cover_hue: 'amber',
    tags: ['integration'], publish: true,
  });
}
