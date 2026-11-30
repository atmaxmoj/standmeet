// chat-book-not-connected.spec.ts —— code visitor with granted_skills
// includes calendar.book, BUT owner hasn't completed OAuth. Tool must
// stay hidden — visitor can hold a permission for something that
// doesn't exist on the owner side.
//
// The chat room's standing "book a time" button follows the same fact: it shows only where the
// session's tool_specs carry calendar_book, i.e. only once the owner's calendar is connected.

import { test, expect } from '@/fixtures/test';
import type { Page, Playwright } from '@playwright/test';

import { issueCodeWithSkills, expectCalendarBookExposed, type IssuedCode } from '@/fixtures/agent-skills-grant';
import {
  OWNER, connectGCalOnExistingOwner, seedOwnerCredentialed, teardownSeed, type BaseSeed,
} from '@/fixtures/gcal-setup';
import { openReader } from '@/fixtures/navigate';
import { issueSession } from '@/fixtures/visitor';

test.describe('chat · calendar.book gated out when owner not authorized', () => {
  let seed: BaseSeed;
  let code: IssuedCode;
  test.beforeAll(async ({ playwright }) => {
    seed = await prep(playwright);
    code = await issueCodeWithSkills(seed.request, seed.csrf, { granted_skills: ['calendar.book'] });
  });
  test.afterAll(async () => { await teardownSeed(seed); });

  const probe = async (): Promise<string> => (await issueSession(seed.request, {
    handle: OWNER.handle, mode: 'code', code: code.code, visitor_name: 'Recruiter Rachel',
  })).session_token;

  test('code grants calendar.book but owner has only credentials (no token)',
    async () => {
      await expectCalendarBookExposed(seed.request, await probe(), false);
    });

  test('the room offers "book a time" only once the calendar is connected', async ({ browser }) => {
    test.setTimeout(180_000);
    await expectCalendarBookExposed(seed.request, await probe(), false);
    const before = await (await browser.newContext()).newPage();
    await enterChat(before, code.code);
    await expect(before.getByTestId('chat-book-time'), 'no calendar connected: no button').toHaveCount(0);
    await connectGCalOnExistingOwner(seed);
    await expectCalendarBookExposed(seed.request, await probe(), true);
    const after = await (await browser.newContext()).newPage();
    await enterChat(after, code.code);
    await expect(after.getByTestId('chat-book-time'), 'calendar connected: the button is there').toBeVisible();
    await before.context().close();
    await after.context().close();
  });
});

// enterChat —— the ?code entry, a name, and the chat room is up.
async function enterChat(page: Page, code: string): Promise<void> {
  await openReader(page, `/?code=${code}`);
  const session = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/sessions') && r.status() === 200, { timeout: 15_000 },
  );
  await page.getByTestId('visitor-name-input').fill('Rachel');
  await page.getByTestId('visitor-name-submit').click();
  await session;
  await expect(page.getByTestId('chatroom')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('chat-input-field')).toBeVisible();
}

async function prep(playwright: Playwright): Promise<BaseSeed> {
  return seedOwnerCredentialed(playwright);   // creds saved but NOT OAuthed
}
