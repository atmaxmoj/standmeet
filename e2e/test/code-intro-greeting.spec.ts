// code-intro-greeting.spec.ts —— the name picker fetches a code intro before issue:
// owner per-role greeting saying "what this is" + the "Up to N people — M already in"
// member-count line.
//
// Business story:
//   1. Owner creates a role with a greeting, issues a code with max_members=2 referencing it.
//   2. Visitor scans the code → the name picker shows the owner's greeting +
//      "Up to 2 people … 0 already in".
//   3. After the first named visitor joins, a fresh context scanning again shows
//      "1 already in" (member_count is live).
//
// Boundaries (all branches I wrote myself, pinned down one by one):
//   - role has no greeting set → the backend falls back to "This is <handle>'s AI…"
//   - max_members=1 → singular "Up to 1 person" (not "people").
//   - max_members unset (unlimited) → the member-count line is empty → the picker falls
//     back to "More than one person…"
//   - invalid code → intro fetch fails → no greeting + fallback member-count line, picker
//     does not crash.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext, Browser, Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { initMCP } from '@/fixtures/mcp';
import { enterCodeSession, openReader } from '@/fixtures/navigate';
import { createRole } from '@/fixtures/roles';

const OWNER = {
  email: 'intro-owner@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'introowner',
  fullName: 'Intro Owner',
};

const CODE = 'INTRO-001'; // Greeter role, max_members=2
const DEFAULT_CODE = 'INTRO-DEFAULT'; // Plain role (no greeting), max_members=3
const SOLO_CODE = 'INTRO-SOLO'; // Greeter role, max_members=1
const OPEN_CODE = 'INTRO-OPEN'; // Greeter role, max_members unset = unlimited
const BAD_CODE = 'NOPE-404'; // never created

const GREETING =
  "This is Intro Owner's AI — ask it anything, it answers in their voice.";
// The picker's translated default (visitor.visitorNamePicker.defaultGreeting), used when the role
// has no greeting. It names the owner by name ("Intro", the first word of "Intro Owner"), as the
// line under it does, never by the handle ("introowner").
const DEFAULT_GREETING =
  'Intro gave you this code. An AI answers from what Intro has written, in their words.';

test.describe('code intro · greeting + member-count on name picker', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwnerWithGreetingCode(playwright);
  });

  test('picker shows owner greeting + "Up to 2 people … 0 already in"',
    async ({ page }) => {
      await openReader(page, `/?code=${CODE}`);
      await expect(page.getByTestId('visitor-name-greeting')).toHaveText(GREETING, {
        timeout: 5_000,
      });
      await expect(page.getByTestId('visitor-name-capacity')).toContainText(
        'Up to 2 people can use this code — 0 already in.',
      );
    });

  test('after one named visitor, fresh scan shows "1 already in"',
    async ({ browser }) => {
      await enterAsName(browser, 'Recruiter Alice');
      // A fresh context (no LS) scanning the same code → the intro reflects member_count=1.
      const ctx = await browser.newContext();
      const fresh = await ctx.newPage();
      await openReader(fresh, `/?code=${CODE}`);
      await expect(fresh.getByTestId('visitor-name-capacity')).toContainText(
        'Up to 2 people can use this code — 1 already in.',
        { timeout: 5_000 },
      );
      await ctx.close();
    });

  test('role without greeting → default "This is <handle>\'s AI…"',
    async ({ page }) => {
      await openReader(page, `/?code=${DEFAULT_CODE}`);
      await expect(page.getByTestId('visitor-name-greeting')).toHaveText(
        DEFAULT_GREETING,
        { timeout: 5_000 },
      );
      await expect(page.getByTestId('visitor-name-capacity')).toContainText(
        'Up to 3 people can use this code — 0 already in.',
      );
    });

  test('max_members=1 → singular "Up to 1 person"',
    async ({ page }) => {
      await openReader(page, `/?code=${SOLO_CODE}`);
      const cap = page.getByTestId('visitor-name-capacity');
      await expect(cap).toContainText('Up to 1 person can use this code — 0 already in.', {
        timeout: 5_000,
      });
      await expect(cap).not.toContainText('1 people');
    });

  test('unlimited (max_members unset) → falls back to "More than one person…"',
    async ({ page }) => {
      await openReader(page, `/?code=${OPEN_CODE}`);
      const cap = page.getByTestId('visitor-name-capacity');
      await expect(cap).toContainText('More than one person can use this code.', {
        timeout: 5_000,
      });
      await expect(cap).not.toContainText('Up to');
    });

  test('invalid code → the intro refuses it → no name picker; told why, then the front page',
    async ({ page }) => {
      await openReader(page, `/?code=${BAD_CODE}`);
      // The picker waits for the intro; a code the backend refuses never gets "ACCESS GRANTED"
      // and a name field (2026-10-05). The visitor is told the code does not open (2026-10-16:
      // never a silent switch to the public tier), then goes on as a public visitor.
      await expect(page.getByTestId('visitor-code-closed-why')).toContainText(/no such code/i, { timeout: 15_000 });
      await expect(page.getByTestId('visitor-name-input')).toHaveCount(0);
      await page.getByTestId('visitor-code-closed-continue').click();
      await expect(page.getByTestId('default-home')).toBeVisible({ timeout: 15_000 });
    });
});

// enterAsName — a separate context goes through the full entry flow to become a named
// member (bumping member_count).
async function enterAsName(browser: Browser, name: string): Promise<void> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await enterCodeSession(page, CODE, name);
  await ctx.close();
}

async function initOwnerWithGreetingCode(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  await seedGreetingCodes(request);
  await request.dispose();
}

async function seedGreetingCodes(request: APIRequestContext): Promise<void> {
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const apiToken = await createAPIToken(request, csrf, 'intro-seed-token');
  await initMCP(request, apiToken);
  const greeter = await createRole(request, csrf, {
    name: 'Greeter',
    description: 'role carrying a custom greeting',
    greeting: GREETING,
    corpus_uris: ['wiki://**', 'output://**'],
  });
  const plain = await createRole(request, csrf, {
    name: 'Plain',
    description: 'role with no greeting — exercises the default',
    corpus_uris: ['wiki://**'],
  });
  await createCode(request, csrf, {
    code: CODE, label: 'Code intro greeting test',
    assumed_role_id: greeter.id, max_members: 2,
  });
  await createCode(request, csrf, {
    code: DEFAULT_CODE, label: 'Default greeting',
    assumed_role_id: plain.id, max_members: 3,
  });
  await createCode(request, csrf, {
    code: SOLO_CODE, label: 'Single seat',
    assumed_role_id: greeter.id, max_members: 1,
  });
  await createCode(request, csrf, {
    code: OPEN_CODE, label: 'Unlimited seats',
    assumed_role_id: greeter.id, // max_members unset → unlimited
  });
}
