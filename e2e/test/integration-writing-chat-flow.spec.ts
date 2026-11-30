// integration-writing-chat-flow.spec.ts -- writings → chat integration:
// owner publishes writing -> visitor opens it -> asks in the reader chat beside it (the reader
// shell's right rail, the same chat a wiki note has) -> the owner's public model answers there.
//
// Until 2026-11-30 an essay ended in a follow-up form that handed the question to the home page
// (/?q=); every reading page now wears the wiki's shell, so the visitor asks in place.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext, Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { createRole } from '@/fixtures/roles';
import { seedPublicWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken, execSQL } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { openReader } from '@/fixtures/navigate';
import { createProvider } from '@/fixtures/providers';

const MOCK = 'http://llm-gateway:9300';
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

  // A codeless visitor asks right beside the essay; the owner's public model answers in place.
  test('visitor reads writing → asks in the reader chat → the public model answers there',
    async ({ page }) => {
      await openReader(page, '/writings/writing-chat-test');
      await expect(page.getByTestId('writing-article-title'))
        .toHaveText('Writing Chat Test');

      const chat = page.getByTestId('reader-chat');
      const input = chat.getByTestId('chat-input-field');
      await expect(input).toBeVisible({ timeout: 10_000 });
      await input.fill('what is this essay about?');
      await input.press('Enter');
      await expect(chat).toContainText('what is this essay about?', { timeout: 10_000 });
      await expect(chat.getByTestId('answer-body')).toBeVisible({ timeout: 20_000 });
      await expect(page, 'the visitor stays on the essay').toHaveURL(/\/writings\/writing-chat-test/);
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
  // The public tier: a codeless visitor's questions run on the owner's public model. Without it the
  // reader chat shows the bring-your-own-key panel instead of an input.
  const pub = await createProvider(request, csrf, {
    label: 'public-free', provider: 'deepseek', endpoint: MOCK, model: 'model-public', key: 'sk-public',
  });
  execSQL(`UPDATE roles SET provider_id='${pub.id}' WHERE name='public'`);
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
