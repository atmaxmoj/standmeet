// admin-preview.spec.ts —— admin preview: code picker, BYOAI card,
// coded preview banner, suggested questions.
//
// User story:
//   1. code picker → click code → right side preview frame changes
//   2. BYOAI card → click → "byoai mode · public scope" shown
//   3. coded preview → banner shows code label + "scoped to N topics"
//   4. coded preview → suggested questions from code.ghosts

import { test, expect } from '@/fixtures/test';
import type { Page, Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { seedPublicWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { initMCP } from '@/fixtures/mcp';
import { gotoAdminSection } from '@/fixtures/navigate';

const OWNER = {
  email: 'preview@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'preview',
  fullName: 'Preview Owner',
};

const CODE = 'PREV-001';
const STARTERS = ['What do you do?', 'Tell me about your work'];

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('admin preview', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('code picker → select code → preview updates',
    async ({ adminPage }) => {
      await openPreview(adminPage);
      // Code picker should list our code
      const codePicker = adminPage.getByTestId('code-picker');
      await expect(codePicker).toBeVisible({ timeout: 5_000 });
      // Click on our code
      await adminPage.getByTestId('code-picker').getByRole('button', { name: 'Preview Test' }).click();
      // Preview banner should show code label
      await expect(adminPage.getByTestId('preview-frame'))
        .toContainText('Preview Test', { timeout: 5_000 });
    });

  test('coded preview → suggested questions rendered',
    async ({ adminPage }) => {
      await openPreview(adminPage);
      await adminPage.getByTestId('code-picker').getByRole('button', { name: 'Preview Test' }).click();
      // Suggested questions from the code
      await expect(adminPage.getByText(STARTERS[0]!)).toBeVisible({ timeout: 5_000 });
    });

  // F-C-9 — this panel is called "PREVIEW · VISITOR VIEW", but the coded branch used to
  // show a sentence admin itself assembled from adminPages.preview.codedWelcome*, with
  // the first 8 chars of assumed_role_id printed inside it.
  // What a real visitor sees is visitor.codedWelcome("…I'm an AI grounded in
  // {handle}'s curated corpus…"). The test above only asserts the code label appears,
  // so it would pass for either the assembled sentence or the real one.
  test('the coded preview shows the visitor’s own welcome, not an admin-written one',
    async ({ adminPage }) => {
      await openPreview(adminPage);
      await adminPage.getByTestId('code-picker').getByRole('button', { name: 'Preview Test' }).click();
      const frame = adminPage.getByTestId('preview-frame');
      await expect(frame, '这是访客那句欢迎语,不是 admin 另写的一句')
        .toContainText(/I answer from what .+ has written, in their words\. You came in with the code PREV-001/, { timeout: 5_000 });
      await expect(frame, '访客文案里不该出现内部 id')
        .not.toContainText(/[0-9a-f]{8}…/);
    });

  // Owner, 2026-11-30: the frame "doesn't look like see it as a visitor" — it was sentences about
  // the visitor. Now it is the visitor's first screen: for a code, the room drawn by its own pieces,
  // its real input carrying the code's first suggested question as the hint. Look only: inert.
  test('a code shows the room the visitor lands in: its input, with the code’s suggestion as the hint',
    ({ adminPage }) => codedRoomPreview(adminPage));

  test('BYOAI card → click → public scope banner',
    async ({ adminPage }) => {
      await openPreview(adminPage);
      await adminPage.getByTestId('code-picker').getByRole('button', { name: /Their own key/i }).click();
      await expect(adminPage.getByTestId('preview-frame'))
        .toContainText(/only what everyone can read/i, { timeout: 5_000 });
      // A codeless visitor with their own key starts on the real /gate (the key panel).
      await expect(adminPage.getByTestId('preview-frame').getByTestId('preview-page'))
        .toHaveAttribute('src', '/gate');
    });

  // The no-code face reads the instance's public_chat (stubbed per state), like Today's reach line.
  test('the no-code view follows public_chat: open, spent, closed', ({ adminPage }) => noCodeView(adminPage));

  // Owner, 2026-11-30 (a phone, an instance with dozens of application codes): "这个应该自己scroll".
  // The codes stacked in one column, so the picker ran several screens and pushed the preview and
  // "with your own key" far below. The codes scroll in their own box; the options around stay put.
  // Runs last: the extra codes would push PREV-001 off the picker's first page for the tests above.
  test('many codes: the code list scrolls in its own box, the page does not', async ({ adminPage: page, playwright }) => {
    test.setTimeout(90_000);
    await seedManyCodes(playwright, 24);
    // Reach the page on a wide window (on a phone the section list is a drawer), then narrow it.
    await openPreview(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const list = page.getByTestId('code-picker-list');
    await expect(list.getByRole('button').first()).toBeVisible({ timeout: 10_000 });
    const { client, scroll } = await list.evaluate((el) => ({ client: el.clientHeight, scroll: el.scrollHeight }));
    expect(client, 'the list box is bounded (at most 60% of the window)').toBeLessThanOrEqual(844 * 0.6);
    expect(scroll, 'the codes overflow the box, so it scrolls').toBeGreaterThan(client);
    // Bounding the box must not squeeze the rows (flex items shrink by default: each row was pressed
    // shorter than its two lines, which spilled over the next row). Every row holds its own content.
    const squeezed = await list.evaluate((el) => [...el.querySelectorAll(':scope > button')]
      .filter((b) => b.scrollHeight > b.clientHeight + 1).length);
    expect(squeezed, 'no row is squeezed shorter than its content').toBe(0);
    await expect(page.getByRole('button', { name: /^Their own key/ }), 'the option after the list')
      .toBeAttached();
  });
});

async function noCodeView(page: Page): Promise<void> {
  let chat = 'true';
  await page.route('**/api/v1/instance', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json() as object), public_chat: chat } });
  });
  await openPreview(page);
  await page.getByRole('button', { name: /^No code/ }).click();
  await expect(page.getByTestId('preview-frame').getByTestId('preview-page'), 'no code: the real home page')
    .toHaveAttribute('src', '/');
  await expect(page.getByTestId('preview-frame'), 'chat is open').toContainText('can ask now');
  for (const [value, words] of [['spent', 'free questions are used up'], ['false', 'only with their own key']]) {
    chat = value as string;
    await page.reload(); // the instance is read again on load
    await page.getByRole('button', { name: /^No code/ }).click();
    await expect(page.getByTestId('preview-frame')).toContainText(words as string);
  }
}

async function codedRoomPreview(page: Page): Promise<void> {
  await openPreview(page);
  await page.getByTestId('code-picker').getByRole('button', { name: 'Preview Test' }).click();
  const room = page.getByTestId('preview-frame').getByTestId('preview-room');
  await expect(room.getByTestId('chat-input-field'), 'the room’s own input').toBeVisible({ timeout: 5_000 });
  await expect(room, 'the code’s first suggestion is the hint, as the visitor gets it').toContainText(STARTERS[0]!);
  await expect(room, 'a preview: nothing can be typed or sent').toHaveAttribute('inert', '');
}

async function seedManyCodes(playwright: Playwright, n: number): Promise<void> {
  const request = await playwright.request.newContext();
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  for (let i = 0; i < n; i++) {
    await createCode(request, csrf, { code: `MANY-${String(i).padStart(3, '0')}`, label: `Application ${i}` });
  }
  await request.dispose();
}

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const apiToken = await createAPIToken(request, csrf, 'preview-seed');
  const sid = await initMCP(request, apiToken);
  await seedPublicWiki(request, apiToken, sid, {
    body: 'preview intro.', title: 'Preview Intro',
  });
  await createCode(request, csrf, {
    code: CODE, label: 'Preview Test',
    ghosts: STARTERS,
  });
  await request.dispose();
}

async function openPreview(page: Page): Promise<void> {
  await gotoAdminSection(page, 'preview');
  await page.waitForURL('**/admin/preview', { timeout: 5_000 });
}
