// reader-chat-on-reading-pages.spec.ts —— the reader shell's chat (ReaderChat, the SDK <Agent>) on
// the essay pages, the same chat a wiki note has.
//
// Until 2026-11-30 /writings carried a floating pill + panel (FloatingChatDock) of its own, and an
// essay ended in a follow-up form; the owner unified every reading page on the wiki's shell
// (reader-shell-one-layout.spec.ts holds the layout). This spec holds the chat's behavior there:
//   1. the chat is present with no session (the owner's public tier answers a codeless reader)
//   2. with a session it is the same box, no pill to open
//   3. it reuses the main chat's rendering (throbber + answer body, no reset)
//   4. the full retrieval flow (summary line + citations + throbber clears)
//   5. a turn carries the current entry's doc_context — a wiki note and an essay alike

import { test, expect } from '@/fixtures/test';
import type { Page, Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { seedPublicWiki, seedWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { scriptMockToolCall } from '@/fixtures/mock-llm-script';
import { openReader, enterCodeSession } from '@/fixtures/navigate';

const OWNER = {
  email: 'dock-owner@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'dockowner',
  fullName: 'Dock Owner',
};

const CODE = 'DOCK-001';
const ESSAY = 'reader-chat-essay';

test.describe('the reader chat on the essay pages', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('no session → the reader chat is there, and no floating pill', async ({ page }) => {
    await openReader(page, '/writings');
    await expect(page.getByTestId('reader-chat')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('floating-dock-pill')).toHaveCount(0);
  });

  test('with a session → the same chat box, its input ready, no pill to open', async ({ page }) => {
    await enterCodeSession(page, CODE);
    await expect(page.getByTestId('session-strip')).toBeVisible({ timeout: 5_000 });
    await openReader(page, '/writings');
    await expect(page.getByTestId('reader-chat').getByTestId('chat-input-field'))
      .toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('floating-dock-pill')).toHaveCount(0);
  });

  // #35: the reader chat reuses the main chat's ChatTranscript — same throbber + answer body
  // (the real ChatMarkdown pipeline), no reset button (removed at the owner's request).
  test('reuses main-chat rendering: ask → throbber + answer-body (no reset)', async ({ page }) => {
    await enterCodeSession(page, CODE);
    await openReader(page, '/writings');
    const chat = page.getByTestId('reader-chat');
    await expect(chat.getByRole('button', { name: /reset/i })).toHaveCount(0);
    const input = chat.getByTestId('chat-input-field');
    await input.fill('tell me about yourself');
    await input.press('Enter');
    await expect(chat.getByTestId('answer-pending')).toBeVisible({ timeout: 5_000 });
    await expect(chat.getByTestId('answer-body')).toBeVisible({ timeout: 15_000 });
    await expect(chat.getByTestId('answer-body')).toContainText(/./);
  });

  // #35 completeness: the big chat's tool summary + citations + throbber-clears hold here too.
  test('full flow: corpus_search 卡 + hit + citations + throbber 清除', fullFlow);

  // #36: asking from an entry → the turn carries that entry's doc_context (plumbing; reference
  // quality is covered by eval).
  test('location-aware: a wiki note turn carries its doc_context', async ({ page }) => {
    await expectDocContext(page, '/wiki/projects/lucerna', {
      title: 'Lucerna', path: 'projects/lucerna', genre: 'wiki',
    });
  });

  test('location-aware: an essay turn carries its doc_context', async ({ page }) => {
    await expectDocContext(page, `/writings/${ESSAY}`, { path: ESSAY, genre: 'writing' });
  });
});

async function fullFlow({ page }: { page: Page }): Promise<void> {
  await enterCodeSession(page, CODE);
  await openReader(page, '/writings');
  const chat = page.getByTestId('reader-chat');

  // Mock is pure registration: register corpus_search (renders the SearchHitsCard)
  // + corpus_read (records the citation) for this turn; embed both tags.
  const searchTag = await scriptMockToolCall(page.request, {
    name: 'corpus_search', args: { query: 'lucerna' },
  });
  const readTag = await scriptMockToolCall(page.request, {
    name: 'corpus_read', args: { path: 'projects/lucerna' },
  });

  const input = chat.getByTestId('chat-input-field');
  await input.fill(`tell me about lucerna${searchTag}${readTag}`);
  await input.press('Enter');

  // Retrieval collapses into a single retrieval-summary line (UX-10); which doc was hit is
  // asserted on the citation row (data-citation-path) below.
  await expect(chat.getByTestId('retrieval-summary')).toBeVisible({ timeout: 20_000 });
  await expect(chat.getByTestId('retrieval-summary')).toContainText('read 1 of the notes');
  await expect(chat.getByTestId('tool-card-corpus_read')).toHaveCount(0);
  await expect(chat.getByTestId('citations')).toBeVisible();
  await chat.getByTestId('citations').locator('summary').click();
  const row = chat.locator('[data-testid="citation-row"][data-citation-path="projects/lucerna"]');
  await expect(row).toHaveAttribute('href', '/wiki/projects/lucerna');
  await expect(row).toHaveAttribute('target', '_blank');
  await expect(chat.getByTestId('tool-throbbers')).toHaveCount(0, { timeout: 20_000 });
}

// expectDocContext —— ask from the reader chat on `path`; the turn request carries doc_context
// (title/path/genre), which the backend injects so the AI can resolve "this piece".
type DocContext = { title?: string; path: string; genre: string };
type TurnBody = { doc_context?: DocContext };

async function expectDocContext(page: Page, path: string, want: DocContext): Promise<void> {
  await enterCodeSession(page, CODE);
  let turnBody: TurnBody | null = null;
  await page.route('**/api/v1/agent/turn', async (route) => {
    turnBody = route.request().postDataJSON() as TurnBody;
    await route.continue();
  });
  await openReader(page, path);
  const chat = page.getByTestId('reader-chat');
  const input = chat.getByTestId('chat-input-field');
  await input.fill('tell me more about this');
  await input.press('Enter');
  await expect(chat.getByTestId('answer-body')).toBeVisible({ timeout: 15_000 });
  // turnBody is only assigned inside the route closure → TS narrows it to null; cast it back.
  expect((turnBody as TurnBody | null)?.doc_context).toMatchObject(want);
}

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const apiToken = await createAPIToken(request, csrf, 'dock-seed');
  const sid = await initMCP(request, apiToken);
  await seedPublicWiki(request, apiToken, sid, {
    body: 'dock owner intro.', title: 'Dock Intro',
  });
  // Lucerna — lets the mock run corpus_search → cite (mirroring the big chat's full flow).
  // Marked indexed so the /wiki/projects/lucerna landing page renders (location-aware test).
  const luc = await seedWiki(request, apiToken, sid, {
    body: 'lucerna is a local-first knowledge tool.',
    title: 'Lucerna', path: 'projects/lucerna',
  });
  await callTool(request, apiToken, sid, 'seo.set_entry_seo', {
    genre: 'wiki', id: luc.wikiID, excerpt: 'a local-first knowledge tool', published: true,
  });
  await callTool(request, apiToken, sid, 'writing_create', {
    slug: ESSAY, title: 'Reader Chat Essay', excerpt: 'An essay with the reader chat beside it.',
    body_md: 'This essay is read with the chat in the right rail.', tags: ['chat'], publish: true,
  });
  await createCode(request, csrf, { code: CODE, label: 'Dock test' });
  await request.dispose();
}
