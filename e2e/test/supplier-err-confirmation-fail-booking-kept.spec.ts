// supplier-err-confirmation-fail-booking-kept.spec.ts -- Section 4, error
// stream matrix E11. Multi-step partial: the booking already committed
// (the event landed) -> then the **confirmation email send fails** -> the
// booking is **kept** (getMockEvents still has that event), the card shows a
// send error, **no rollback**, no crash.
// Same failure class as E8 (supplier-err-smtp-fail) but focused on the
// guarantee that "the booking is not rolled back": writing to the DB and
// sending the mail are two steps, and the later step failing must never undo
// the earlier one.
//
// Error stream E11: booking commits, then the confirmation email send fails →
// the booking is KEPT (the event still exists via getMockEvents), the card shows
// a send error, no rollback, no crash.
//
// RED / TDD: goes green once send_confirmation maps an SMTP failure to a
// friendly in-card error and **does not roll back an already-committed
// booking**.

import { test, expect } from '@/fixtures/test';
import type { FrameLocator, Page, Playwright } from '@playwright/test';

import {
  configureMailSupplier, clearMailpit, armSMTPFault, resetSMTPFault,
} from '@/fixtures/mail';
import { getMockEvents } from '@/fixtures/gcal';
import {
  seedCodeVisitorOnConnectedOwner, teardownSeed, OWNER, type CodedSeed,
} from '@/fixtures/gcal-setup';
import { scriptMockToolCall } from '@/fixtures/mock-llm-script';
import { openReader } from '@/fixtures/navigate';

const TOPIC = 'Intro call about backend work';

test.describe('supplier error stream · confirmation send fails but booking is kept (E11)', () => {
  let seed: CodedSeed;
  test.beforeAll(async ({ playwright }: { playwright: Playwright }) => { seed = await prep(playwright); });
  test.afterAll(async () => { await resetSMTPFault(seed.request); await teardownSeed(seed); });

  test('booking commits → confirmation send fails → event kept, card shows error, no rollback, no crash',
    async ({ browser }) => {
      await clearMailpit(seed.request);

      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await enterWithProfile(page, seed.code.code, 'Dana', 'dana.profile@example.com');
      await bookInChat(page, 14);

      // booking committed first — the event exists BEFORE the send fault matters.
      const before = await getMockEvents(seed.request);
      expect(before.length, 'booking committed (event exists)').toBeGreaterThanOrEqual(1);

      // now arm the SMTP fault and trigger the confirmation send from the card.
      await armSMTPFault(seed.request, { mode: 'connection_refused', times: 1 });
      const frame = bookedFrame(page);
      const prompt = frame.getByTestId('booking-email-prompt');
      // This line also serves as the **precondition**: the whole confirmation
      // card only renders when the host believes mail can be delivered
      // (`ownerCanDeliver`). Being visible = **this owner's mail supplier is
      // configured**, so the two assertions below really measure "configured
      // but unreachable right now", not "never configured".
      await expect(prompt, 'precondition: mail IS configured (the card rendered)')
        .toBeVisible({ timeout: 10_000 });
      await frame.getByTestId('booking-email-use-profile').click();

      // card shows a friendly send error and stays un-sent.
      const err = frame.getByTestId('booking-email-error');
      await expect(err, 'friendly card error').toBeVisible({ timeout: 10_000 });
      const errText = (await err.textContent()) ?? '';
      expect(errText, 'no stack / raw smtp error')
        .not.toMatch(/panic|goroutine|stack|dial tcp|connection refused/i);

      // * F-C-42: **must not describe "unreachable right now" as "never
      // configured"**. This message is said to the visitor -- it would be
      // both false and an incidental leak of the owner's configuration state.
      expect(errText, 'configured but unreachable must not read as "owner never set up email"')
        .not.toMatch(/set up email|configured email|not configured/i);
      // Assert both directions: asserting only "does not contain that phrase"
      // would let an empty message pass too ([[assertion-that-cannot-fail]]).
      expect(errText, 'it must say the send failed now, and that the booking is still held')
        .toMatch(/couldn't send|try again/i);
      await expect(prompt).toHaveAttribute('data-sent', 'false');

      // load-bearing: the booking was NOT rolled back by the send failure.
      const after = await getMockEvents(seed.request);
      expect(after.length, 'event still kept after send failure (no rollback)')
        .toBe(before.length);

      await ctx.close();
    });
});

function bookedFrame(page: Page): FrameLocator {
  return page.frameLocator('[data-testid="mcp-app-card-calendar_book"]');
}

async function enterWithProfile(
  page: Page, code: string, name: string, email?: string,
): Promise<void> {
  // The name picker has no email field any more: a returning visitor's address is the browser's
  // saved one (`standmeet-visitor-email`), sent with the name. Seed it before the page loads.
  if (email !== undefined) {
    await page.addInitScript((saved) => window.localStorage.setItem('standmeet-visitor-email', saved), email);
  }
  await openReader(page, `/?code=${code}`);
  const session = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/sessions') && r.status() === 200, { timeout: 15_000 },
  );
  await page.getByTestId('visitor-name-input').waitFor({ state: 'visible', timeout: 15_000 });
  await page.getByTestId('visitor-name-input').fill(name);
  await page.getByTestId('visitor-name-submit').click();
  await session;
}

async function bookInChat(page: Page, hour: number): Promise<void> {
  const tag = await scriptMockToolCall(page.request, {
    name: 'calendar_book',
    args: { topic: TOPIC, duration_min: 30, preferred_times: [future(7, hour)] },
  });
  const input = page.getByTestId('chat-input-field');
  await input.fill(`book me a 30-minute chat next week, please${tag}`);
  await input.press('Enter');
  await expect(page.getByTestId('mcp-app-card-calendar_book')).toBeVisible({ timeout: 20_000 });
}

function future(days: number, hour: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}

async function prep(playwright: Playwright): Promise<CodedSeed> {
  const seed = await seedCodeVisitorOnConnectedOwner(playwright, {
    granted_skills: ['calendar.book'], max_bookings: 9,
  });
  await configureMailSupplier(seed.request, OWNER.email, OWNER.password);
  return seed;
}
