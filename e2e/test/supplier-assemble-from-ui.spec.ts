// supplier-assemble-from-ui.spec.ts -- #155 contract (implemented, green): the owner wires
// up a supplier from scratch in the admin UI -- pick the "calendar" seam -> click
// Connect -> go through OAuth -> card shows Connected.
//
// The spec-driven supplier UI assembly flow is implemented; this test actually compiles,
// actually runs, actually goes green (originally a RED target contract, now green after
// implementation).
//
// Design points (provider-agnostic): a supplier fills a **seam** ("calendar", the name
// booker's Requires recognizes); the real backing provider in prod is Google/Outlook/CalDAV,
// and the e2e uses a mock (gcal.ts already has a mock OAuth flow +
// /api/admin/suppliers/.../{init,status,disconnect} -- reused, nothing new built). So this
// test has nothing to do with real Google; real Google needs a real account and is manually
// verified under #107/#108.
//
// Follow-up for the full loop (connect -> DepRegistry admits per Requires:["calendar"] ->
// calendar_book unblocks assembly, which is exactly the gap #154 booker hit) gets its own
// assertion separately; this test first pins down the "connected from the UI" main path.

import { test, expect } from '@/fixtures/test';
import { revealAdminNavItem } from '@/fixtures/navigate';

import { claim } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';

const OWNER = {
  email: 'alice@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'alice',
  fullName: 'Alice Anderson',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('supplier · assemble a supplier from the admin UI', () => {
  // Covers the spec-driven supplier UI assembly flow (docs/design/supplier.md §8). Implemented, green.

  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), {
      email: OWNER.email, password: OWNER.password,
      handle: OWNER.handle, fullName: OWNER.fullName,
    });
    await request.dispose();
  });

  // The adminPage fixture already runs owner login, handing us a page already inside admin.
  test('owner clicks Connect on /admin/suppliers to wire up calendar → shows Connected', async ({
    adminPage: page,
  }) => {
    // adminPage lands on admin; navigate into the suppliers section from a known entry point (not page.goto).
    await (await revealAdminNavItem(page, 'suppliers')).click();

    // The suppliers section lists one card per service (supplier-row-<id>); the calendar one is the
    // Google Calendar card. Not yet connected.
    const card = page.getByTestId('supplier-row-google-calendar');
    await expect(card).toBeVisible();
    await expect(card.getByTestId('supplier-status')).toHaveText(/^(not connected|未连接)$/i);

    // Every card starts closed: its form sits behind the card's "connect" toggle.
    await card.getByTestId('supplier-connect-toggle').click();

    // Owner fills in their own OAuth client credentials on the card (filled through the UI, no env fallback).
    await card.getByTestId('supplier-field-client_id').fill('mock-client-id');
    await card.getByTestId('supplier-field-client_secret').fill('mock-client-secret');

    // Click Connect -> OAuth flow (mock) -> back to the suppliers section.
    await card.getByTestId('supplier-connect-button').click();
    await page.waitForURL('**/admin/suppliers**');

    // Assembly succeeded: the card now reads Connected. Whole-text match on the status word: the
    // card's tool descriptions ("Ask the connected calendar…") also contain the word.
    await expect(card.getByTestId('supplier-status')).toHaveText(/^(connected|已连接)$/i);
  });
});
