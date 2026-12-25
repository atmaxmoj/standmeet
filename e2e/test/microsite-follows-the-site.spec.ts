// microsite-follows-the-site.spec.ts — a microsite depends on the SITE's SDK; it carries no copy.
//
// `import … from '@standmeet/sdk'` in a page's source is the declaration: the browser takes the module
// from the instance (/sdk/…) when the page opens. So an upgrade reaches every page at once, and no
// page has to be built again for it (owner, 2026-12-25: "a way to depend, to declare that I follow the main site").
//
// Method: publish a page once, then let the site serve a NEWER SDK (its answer to /sdk/ is replaced in
// the browser) and open the same page again. Nobody builds anything.

import type { Page } from '@playwright/test';

import { test, expect } from '@/fixtures/test';
import { claim, login as loginAPI } from '@/fixtures/admin';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { buildSettled, publishPage } from '@/fixtures/microsite-rig';
import { openReader, revealAdminNavItem } from '@/fixtures/navigate';

const OWNER = {
  email: 'follows-site@example.com', password: 'correct-horse-battery-staple',
  handle: 'followssite', fullName: 'Follows Site',
};
const SLUG = 'follows-the-site';
const NEWER = 'WORDS_FROM_THE_NEWER_SDK';

const SOURCE = `import { useState } from 'react';
import { GateWidget } from '@standmeet/sdk';

export default function App() {
  const [n, setN] = useState(0);
  return (
    <main>
      <h1>Written once</h1>
      <button data-sm="count" onClick={() => setN(n + 1)}>pressed {n}</button>
      <GateWidget />
    </main>
  );
}`;

// newerSDK —— the site after an upgrade: the same modules, except that GateWidget says something else
// and the SDK has another id.
async function newerSDK(page: Page): Promise<void> {
  await page.route(/\/sdk\/standmeet-sdk\.js$/, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `export * from '/sdk/standmeet-sdk.js?current';
import { jsx } from '/sdk/react-jsx-runtime.js';
export const GateWidget = () => jsx('p', { className: 'newer', children: '${NEWER}' });`,
  }));
  await page.route(/\/sdk\/standmeet-site\.js$/, (route) => route.fulfill({
    contentType: 'application/javascript', body: "export const id = 'a-newer-sdk';",
  }));
}

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('a microsite follows the site it lives on', () => {
  test.describe.configure({ mode: 'serial', timeout: 180_000 });

  test.beforeAll(async ({ playwright }) => {
    test.setTimeout(300_000);
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), OWNER);
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    await publishPage(request, csrf, SLUG, SOURCE);
    await request.dispose();
  });

  test('the page runs on the SDK the site serves, styled by it', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openReader(page, `/p/${SLUG}`);
    await page.locator('[data-sm="count"]').click();
    await expect(page.locator('[data-sm="count"]'), 'the page is interactive').toHaveText('pressed 1');
    const gate = page.getByTestId('gate-widget');
    await expect(gate).toBeVisible();
    // The widget's look comes from the site's stylesheet: a rule above it, small capitals inside.
    await expect(gate).toHaveCSS('border-top-width', '1px');
    await expect(gate.locator('div').first()).toHaveCSS('text-transform', 'uppercase');
    expect(errors).toEqual([]);
  });

  // `private` too: with no-cache alone, Cloudflare tells the browser to keep the file for four hours
  // (sijie.xyz, v0.1.230).
  test('the browser asks for the SDK on every open', async ({ request }) => {
    for (const file of ['standmeet-sdk.js', 'standmeet-sdk.css', 'standmeet-site.js', 'react.js']) {
      const res = await request.get(`/sdk/${file}`);
      expect(res.status(), file).toBe(200);
      expect(res.headers()['cache-control'], file).toBe('private, no-cache');
    }
  });

  test('the site upgrades → the same build shows the newer SDK', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await newerSDK(page);
    await openReader(page, `/p/${SLUG}`);
    await expect(page.getByText(NEWER)).toBeVisible();
    await expect(page.getByTestId('gate-widget'), 'nothing of the old widget is left').toHaveCount(0);
    await page.locator('[data-sm="count"]').click();
    await expect(page.locator('[data-sm="count"]')).toHaveText('pressed 1');
    expect(errors, 'the prerendered markup of the old SDK causes no error').toEqual([]);
  });

  // The preview frame is sandboxed (no origin of its own), so the site's modules are cross-origin there.
  test('the page is alive in the admin preview too', async ({ adminPage: page }) => {
    await (await revealAdminNavItem(page, 'microsites')).click();
    await page.getByTestId(`microsite-open-${SLUG}`).click();
    const frame = page.frameLocator('[data-testid="microsite-staging-frame"]');
    await frame.locator('[data-sm="count"]').click();
    await expect(frame.locator('[data-sm="count"]')).toHaveText('pressed 1');
    await expect(frame.getByTestId('gate-widget')).toHaveCSS('border-top-width', '1px');
  });

  // The SDK is not in the build any more, so the build has to check the names against it: a wrong one
  // must be the owner's build error, never a page that dies in the reader's browser.
  test('a name the SDK does not have fails the build, and the message names it', async ({ playwright }) => {
    const request = await playwright.request.newContext();
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    const wrong = SOURCE.replaceAll('GateWidget', 'GateWidgett');
    const settled = await buildSettled(request, csrf, SLUG, wrong);
    expect(settled.status).toBe('failed');
    expect(JSON.stringify(settled)).toContain('GateWidgett');
    await request.dispose();
  });
});
