// microsite-preview-state-label.spec.ts —— #3: the editor's preview-pane caption reflects whether
// the previewed build is LIVE or STAGING, computed from latest_build_id vs live_build_id. It used to
// be a hardcoded "preview (staging) — not yet live", which lied whenever the build being previewed
// was already the live one.
//
// Positive + falsifiable: publish a page (build + promote to live) so the previewed build IS the live
// build → open its editor → the caption reads the LIVE label, not the old staging text.

import { test, expect } from '@/fixtures/test';
import { revealAdminNavItem } from '@/fixtures/navigate';

import { claimFreshOwner } from '@/fixtures/seed';
import { login as loginAPI } from '@/fixtures/admin';
import { buildSettled, publishPage } from '@/fixtures/microsite-rig';

const OWNER = {
  email: 'preview-state@example.com', password: 'correct-horse-battery-staple',
  handle: 'previewstate', fullName: 'Preview State Owner',
};
const SLUG = 'presskit';

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('microsite editor · the preview caption is live vs staging (computed, not hardcoded)', () => {
  test.beforeAll(async ({ playwright }) => {
    test.setTimeout(240_000);
    await claimFreshOwner(playwright, OWNER);
    const request = await playwright.request.newContext();
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    await publishPage(request, csrf, SLUG); // create → write → build → promote to live
    await request.dispose();
  });

  test('previewing the live build reads "live", not the old "not yet live"', async ({ adminPage: page }) => {
    test.setTimeout(120_000);
    // Reach the editor by clicking (microsites nav → the page's own row), not a goto teleport.
    await (await revealAdminNavItem(page, 'microsites')).click();
    await page.getByTestId(`microsite-open-${SLUG}`).click({ timeout: 30_000 });

    // The preview pane's caption is the computed state — the live label, because the previewed build
    // is the live build (latest_build_id === live_build_id after promote).
    await expect(page.getByTestId('microsite-preview-state'), 'live build previewed → "live" caption')
      .toHaveText('live', { timeout: 60_000 });
  });

  // The pages list says why a build failed, in the build's own words (not a drawn sentence).
  // The list's latest_build_id is the latest SUCCESSFUL build (ops/microsites_list.go): a page whose
  // only build failed reads "not live", never "build failed". So: one good build, then a broken one.
  // The list row carries no id for a failed build (backend), so the row only says the newest build did
  // not finish and points to the editor; the real error is read there. Never an invented reason.
  test('a failed build says so on the pages list, and the editor shows its real error', async ({ adminPage: page, playwright }) => {
    test.setTimeout(420_000);
    const request = await playwright.request.newContext();
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    const good = await buildSettled(request, csrf, 'broken-page', 'export default function App() { return <main>ok</main>; }');
    expect(good.status).toBe('built');
    const bad = await buildSettled(request, csrf, 'broken-page', 'export default function App() { return <div>; }');
    await request.dispose();
    expect(bad.status).toBe('failed');
    expect(bad.error, 'the build recorded a reason').not.toBe('');
    // The row may show any part of the error (the first line is often a warning), so any of its lines counts.
    const lines = bad.error.split('\n').map((l) => l.trim().slice(0, 25)).filter((l) => l !== '');
    await (await revealAdminNavItem(page, 'microsites')).click();
    const state = page.getByTestId('microsite-state-broken-page');
    await expect(state).toHaveAttribute('data-state', 'failed');
    await expect(state, 'the row says the newest build did not finish').toContainText(/did not finish/i);
    await expect(state, 'no invented reason').not.toContainText('Line 14 of App.tsx');
    await page.getByTestId('microsite-open-broken-page').click({ timeout: 30_000 });
    const editor = page.locator('main');
    await expect.poll(async () => {
      const shown = await editor.innerText();
      return lines.some((l) => shown.includes(l));
    }, { message: 'the editor shows a line of the real build error', timeout: 20_000 }).toBe(true);
  });
});
