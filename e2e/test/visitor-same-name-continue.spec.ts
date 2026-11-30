// visitor-same-name-continue.spec.ts -- pressing START with "the same name"
// in the switch-name modal must continue the conversation: it must not clear
// the transcript, and must not reset the turn count to zero.
//
// The backend was already correct here: resolveMemberWithQuota resolves the
// same name to the same member, and createCodeConversation goes through
// GetOpenChatByMember to resume that member's open chat; the turn quota is
// counted by conversation (CountVisitorTurns), and all of that already
// worked. The bug was purely frontend: even a same-name submission
// re-issued, which triggered a startedAt-reset that cleared the dialogs, and
// the issue response's UsedTurns was always 0 -- making it look reset.
//
// Expected: START with the same name -> closes the modal and continues the
// conversation, with the previous Q&A still there and the turn count unchanged.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext, Browser } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { seedWiki } from '@/fixtures/corpus';
import { createCode } from '@/fixtures/codes';
import { enterCodeSession, openHome, openReader } from '@/fixtures/navigate';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { publishPage } from '@/fixtures/microsite-rig';

const OWNER = {
  email: 'alice@example.com', password: 'correct-horse-battery-staple',
  handle: 'alice', fullName: 'Alice Anderson',
};

const CODE = 'INTRO-001';
const NAME = 'Dana';
// The second test uses a different name = a different member = a clean
// session, avoiding #11 history-restore bringing back the first test's
// (Dana's) same question, which would make getByText hit 2 matches.
const NAME2 = 'Eve';
const QUESTION = 'tell me about lucerna';
const BOUND = 'BOUND-001';
const BOUND_ROOM = 'bound-room';

test.describe('换人窗口同名 START 续聊,不清空不重置', () => {
  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), {
      email: OWNER.email, password: OWNER.password,
      handle: OWNER.handle, fullName: OWNER.fullName,
    });
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    const token = await createAPIToken(request, csrf, 'same-name-seed');
    const sid = await initMCP(request, token);
    await seedWiki(request, token, sid, {
      body: 'lucerna is a local-first knowledge tool.',
      title: 'Lucerna', path: 'projects/lucerna',
    });
    test.setTimeout(600_000);
    await seedCodes(request, csrf, token, sid);
    await request.dispose();
  });

  test('同名 reopen + START → 上一条问答还在 + turn 计数不归零',
    async ({ browser }) => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await enterCodeSession(page, CODE, NAME);

      // #28: the backend writes to the DB at the end of the /agent/turn
      // stream (right before `done`); res.finished() = the stream is fully
      // read = it has been written.
      const turnDone = page.waitForResponse((r) =>
        r.url().includes('/agent/turn') && r.status() === 200, { timeout: 20_000 });
      const input = page.locator('[data-testid="chat-input-field"]');
      await input.fill(QUESTION);
      await input.press('Enter');
      await expect(page.locator('[data-testid="answer-body"]')).toBeVisible({ timeout: 20_000 });
      await (await turnDone).finished();

      const usedSel = '[data-testid="session-strip-turns-used"]';
      const usedBefore = await page.locator(usedSel).innerText();
      expect(usedBefore).not.toBe('0'); // one question was asked, count should be >= 1

      // Click "you · Dana" to reopen the name picker, and submit START with
      // the name unchanged.
      await page.getByTestId('session-strip-switch-name').click();
      await expect(page.getByTestId('visitor-name-input')).toBeVisible({ timeout: 5_000 });
      await page.getByTestId('visitor-name-submit').click();

      // Modal closed -> continued: the previous Q&A is still there, and the
      // turn count wasn't reset.
      await expect(page.getByTestId('visitor-name-input')).toHaveCount(0, { timeout: 5_000 });
      await expect(page.getByText(QUESTION)).toBeVisible();
      expect(await page.locator(usedSel).innerText()).toBe(usedBefore);

      await ctx.close();
    });

  // sijie.xyz, 2026-10-06 (owner: "作为访客,我的同一个码,怎么找我的历史"): lapsed, back, same name —
  // the backend resumed the conversation but the room showed only the welcome.
  test('session lapsed → back with the same code and name → the earlier Q&A is there',
    ({ browser }) => lapsedSameName(browser, 'Fay', 'home'));
  // The owner's own path (sijie.xyz, 2026-10-07): lapsed in the room, reloaded, and v0.1.128 sent
  // them home: the session was cleared a moment before the code was kept (the page had neither).
  test('session lapsed in the room → reload → the name picker, then the earlier Q&A',
    ({ browser }) => lapsedSameName(browser, 'Gil', 'room'));
  test('a code bound to a page: lapsed in its room → reload → the name picker, then the Q&A',
    ({ browser }) => lapsedSameName(browser, 'Hal', 'room', BOUND));

  test('换人窗口点窗外 backdrop → 关窗续聊,不清空',
    async ({ browser }) => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await enterCodeSession(page, CODE, NAME2);

      // #28: the backend writes to the DB at the end of the /agent/turn
      // stream (right before `done`); res.finished() = the stream is fully
      // read = it has been written.
      const turnDone = page.waitForResponse((r) =>
        r.url().includes('/agent/turn') && r.status() === 200, { timeout: 20_000 });
      const input = page.locator('[data-testid="chat-input-field"]');
      await input.fill(QUESTION);
      await input.press('Enter');
      await expect(page.locator('[data-testid="answer-body"]')).toBeVisible({ timeout: 20_000 });
      await (await turnDone).finished();

      // Reopen the name picker -> click a corner outside the modal
      // (the backdrop, not the card) -> should close the modal and keep the
      // original session.
      await page.getByTestId('session-strip-switch-name').click();
      await expect(page.getByTestId('visitor-name-overlay')).toBeVisible({ timeout: 5_000 });
      // A stray click outside the card does nothing now (the dialog's backdrop never discards the
      // visitor's choice); Esc is the way out.
      await page.getByTestId('visitor-name-overlay').click({ position: { x: 5, y: 5 } });
      await expect(page.getByTestId('visitor-name-input')).toBeVisible();
      await page.keyboard.press('Escape');

      await expect(page.getByTestId('visitor-name-input')).toHaveCount(0, { timeout: 5_000 });
      await expect(page.getByText(QUESTION)).toBeVisible();

      await ctx.close();
    });
});

// seedCodes —— CODE, plain; and BOUND, a code bound to a microsite like the owner's NOVEL-WIKI:
// entering it lands on the page; the room is still at /c/<slug>. Bound the way the owner binds it,
// through MCP.
async function seedCodes(
  request: APIRequestContext, csrf: string, token: string, sid: string,
): Promise<void> {
  await createCode(request, csrf, {
    code: CODE, label: 'intro', max_turns_per_session: 50, max_members: 10,
  });
  await publishPage(request, csrf, 'novel', `export default function App() {
  return <main data-testid="microsite">novel</main>;
}`);
  const bound = await createCode(request, csrf, {
    code: BOUND, label: 'bound', slug: BOUND_ROOM, max_turns_per_session: 50, max_members: 10,
  });
  await callTool(request, token, sid, 'codes.set_microsite', { code_id: bound.id, slug: 'novel' });
}

// lapsedSameName —— the session lapsed while the visitor was away (idle TTL); back on the site the
// code still opens, the name picker asks who they are, they give the same name. Same name = same
// member = same conversation: the earlier Q&A must be on screen.
async function lapsedSameName(
  browser: Browser, NAME3: string, back: 'home' | 'room', code = CODE,
): Promise<void> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await enterCodeSession(page, code, NAME3);
  // A page-bound code lands on its page; the visitor's room is /c/<slug>.
  if (code === BOUND) {
    await page.waitForURL(/\/p\/novel/, { timeout: 30_000 });
    await openReader(page, `/c/${BOUND_ROOM}`);
  }
  const turnDone = page.waitForResponse((r) =>
    r.url().includes('/agent/turn') && r.status() === 200, { timeout: 20_000 });
  const input = page.locator('[data-testid="chat-input-field"]');
  await input.fill(QUESTION);
  await input.press('Enter');
  await expect(page.locator('[data-testid="answer-body"]')).toBeVisible({ timeout: 20_000 });
  await (await turnDone).finished();
  // The browser still holds its token; the backend no longer knows it.
  await page.evaluate(() => {
    const raw = localStorage.getItem('standmeet:visitor-session') ?? '{}';
    localStorage.setItem('standmeet:visitor-session',
      JSON.stringify({ ...JSON.parse(raw) as object, session_token: 'lapsed-token-xxxxxxxx' }));
  });
  if (back === 'home') await openHome(page);
  else await page.reload();
  await expect(page.getByTestId('visitor-name-input')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('visitor-name-input').fill(NAME3);
  await page.getByTestId('visitor-name-submit').click();
  await expect(page.getByText(QUESTION), 'the earlier question is back').toBeVisible({ timeout: 15_000 });
  await ctx.close();
}
