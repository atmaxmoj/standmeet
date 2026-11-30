// admin-sidebar.spec.ts —— admin sidebar badges + nav switching.
//
// User story:
//   1. badge: raw unprocessed > 0 → the badge number appears
//   2. badge: requests new > 0 → the badge number appears
//   3. click a nav link → section switches + active moves

import { test, expect } from '@/fixtures/test';
import type { Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { gotoAdminSection } from '@/fixtures/navigate';

const OWNER = {
  email: 'sidebar@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'sidebar',
  fullName: 'Sidebar Owner',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('admin sidebar badges + nav', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  // Regression guard for the sidebar-badge fan-out (F-C-1). The old code was
  // triple-broken and the badge feature was silently dead:
  //   1. wrong paths — `/corpus/raw/` (proxy strips the slash → 200 bare array)
  //      and `/requests/` (backend serves `/access-requests` → 404);
  //   2. an `{items}` object schema against a BARE-array response → the raw
  //      fetch threw a ZodError (an *unhandled* rejection — invisible to
  //      page.on('console'), which is why the earlier lenient test passed);
  //   3. the backend `rawListItem` never carried a `status`, so the
  //      `status === 'unprocessed'` filter was always 0.
  // This asserts the *observable outcome* — both endpoints 200 and the raw
  // badge renders the seeded count — so any of the three regressions is RED.
  // initOwner seeds exactly one unpromoted raw ⇒ the badge must be > 0.
  test('sidebar badges load from the real endpoints and render (F-C-1)',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'raw');
      // The raw badge now counts the WHOLE inbox via the real COUNT(*) growth endpoint
      // (F-L-4), not the page-limited /corpus/raw list. Assert the badge's real source.
      const rawLoaded = adminPage.waitForResponse(
        (r) => r.url().includes('/api/admin/stats/growth') && r.request().method() === 'GET',
        { timeout: 15_000 });
      const reqLoaded = adminPage.waitForResponse(
        (r) => r.url().includes('/api/admin/access-requests'), { timeout: 15_000 });
      await adminPage.reload(); // re-fires the badge fan-out on a fresh document
      const [rawRes, reqRes] = await Promise.all([rawLoaded, reqLoaded]);
      expect(rawRes.status(), 'growth (badge count source) must 200').toBe(200);
      expect(reqRes.status(), 'access-requests path must 200, not 404').toBe(200);
      const badge = adminPage.getByTestId('badge-raw');
      await expect(badge).toBeVisible({ timeout: 10_000 });
      const count = (await badge.textContent() ?? '').trim();
      expect(Number(count)).toBeGreaterThan(0);

      // Leave the group: its sections fold away, and the count they carried shows on the group's
      // own line (the sum of its sections' counts), so "something is waiting in there" is still
      // on the screen.
      await gotoAdminSection(adminPage, 'codes');
      await expect(
        adminPage.getByTestId('admin-nav-group-corpus').locator('..'),
        'a closed group carries the count of what waits inside it',
      ).toContainText(count, { timeout: 10_000 });
    });

  test('click nav link → section switches + active state moves',
    async ({ adminPage }) => {
      await gotoAdminSection(adminPage, 'wiki');
      await adminPage.waitForURL('**/admin/wiki', { timeout: 5_000 });
      // wiki nav should be active
      // aria-current is on the Link wrapper; testid on the inner span. Use
      // locator('..') to reach the parent.
      const wikiNavLink = adminPage.getByTestId('admin-nav-wiki').locator('..');
      await expect(wikiNavLink).toHaveAttribute('aria-current', 'page');
      // Switch to codes
      await gotoAdminSection(adminPage, 'codes');
      await adminPage.waitForURL('**/admin/codes', { timeout: 5_000 });
      const codesNavLink = adminPage.getByTestId('admin-nav-codes').locator('..');
      await expect(codesNavLink).toHaveAttribute('aria-current', 'page');
      // The mark moved, it did not multiply: one entry is the current page, and it is the codes.
      // (The wiki entry itself folded away with its group, so there is nothing of it left to read.)
      const marked = adminPage.getByTestId('admin-sidebar').locator('a[aria-current="page"]');
      await expect(marked, 'exactly one sidebar entry is marked as the current page').toHaveCount(1);
      await expect(marked).toHaveAttribute('href', /\/admin\/codes$/);
    });

  // UX-27 —— the footer's two lines are something the owner sees on every admin page, and
  // neither line is actually about this specific machine: `instance · standmeet` is an i18n
  // constant (every self-hosted instance writes the same thing, so it tells you nothing),
  // and the dash in `uptime · —` is a JSX literal. At the same moment, /admin/system already
  // has a real uptime — the value was already computed, it just was never wired to here.
  // Asserts two things: the footer names this machine, and it reads the same value as the
  // system page.
  test('sidebar footer reports THIS instance and a real uptime (UX-27)',
    async ({ adminPage: page }) => {
      // Go to /admin/system FIRST. The footer is on every admin page, so both uptimes are on
      // THIS screen — and that is what makes the character-exact comparison below possible.
      // The earlier shape read the footer on /admin/dashboard, navigated here, and compared: the
      // store refetches across a navigation, so it was comparing two moments of a RUNNING clock
      // and could only pass inside one second. It failed "6m 46s" vs "6m 50s" with the feature
      // working exactly as designed.
      await gotoAdminSection(page, 'system');
      await expect(
        page.getByTestId('sidebar-instance'),
        '页脚的 instance 必须是这台机器的 handle,不是产品名',
      ).toHaveText(OWNER.handle);
      await expect(page.getByTestId('sidebar-uptime'), 'uptime 必须是个真时长,不是占位横杠')
        .toHaveText(/^\d+[hms]/);
      // Wait for the system page's own uptime to have a value BEFORE sampling. The two render
      // from one store, but not necessarily in the same paint: the footer mounts with the shell
      // while the section is still fetching, so sampling immediately reads "" here and the
      // comparison below fails with the feature working.
      await expect(page.getByTestId('system-uptime')).toHaveText(/^\d+[hms]/);
      // Sample BOTH in ONE evaluate, from one paint. They render from a single store value
      // (`deployView(info).uptime` — AdminSidebar.tsx, SystemSection.tsx), so at any single
      // instant they are equal; two separate reads can still straddle a refetch. Character-exact
      // is kept deliberately: "both look like a duration" would also pass if each side computed
      // its own value, which is the defect (UX-27) this test exists for. `deployView`'s own
      // totality is covered by app/src/lib/admin/system-uptime-single-source.test.ts.
      const [footerText, systemText] = await page.evaluate(() => [
        document.querySelector('[data-testid="sidebar-uptime"]')?.textContent?.trim() ?? '',
        document.querySelector('[data-testid="system-uptime"]')?.textContent?.trim() ?? '',
      ]);
      expect(footerText, '页脚 uptime 不能是空的 —— 空等于空会让下面那条断言永远成立').not.toBe('');
      expect(systemText).toBe(footerText);
    });

  // #34: AdminShell mounts at the layout level → the sidebar doesn't remount when
  // navigating across sections, so its scroll position is preserved (it used to reset to
  // the top on every click). A short viewport forces the sidebar to scroll; scroll down,
  // navigate, then check scrollTop.
  test('persistent layout：sidebar 滚动位置跨导航保留', async ({ adminPage }) => {
    await adminPage.setViewportSize({ width: 1280, height: 460 });
    await gotoAdminSection(adminPage, 'wiki');
    const sidebar = adminPage.getByTestId('admin-sidebar');
    await sidebar.evaluate((el) => { el.scrollTop = 120; });
    expect(await sidebar.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    // Navigate to another section — the layout persists, so the sidebar shouldn't remount/reset to zero.
    await gotoAdminSection(adminPage, 'codes');
    await adminPage.waitForURL('**/admin/codes', { timeout: 5_000 });
    expect(await sidebar.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });
});

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const apiToken = await createAPIToken(request, csrf, 'sidebar-seed');
  const sid = await initMCP(request, apiToken);
  // Seed a raw entry (unprocessed)
  await callTool(request, apiToken, sid, 'corpus.create', {
    genre: 'raw', body: 'unprocessed raw entry for badge test.', source: 'mcp:e2e', tags: [],
  });
  await request.dispose();
}
