// ui-locale-in-url.spec.ts — G (multi-language): the interface language lives in the URL and is
// switchable from the visitor top-right, and the choice persists.
//
// Three properties the owner asked for:
//   1. **In the URL**: `/gate` renders the English UI; `/zh/gate` renders the same page in Chinese,
//      and the language stays in the address bar (a shareable `/zh/…` link opens in Chinese).
//   2. **Top-right switcher**: the public page's top bar carries a language switch; clicking 中文
//      moves the URL under `/zh` and renders Chinese.
//   3. **Persists**: after switching, an un-prefixed page (a later click) stays in the chosen
//      language — the choice rode along in the NEXT_LOCALE cookie.
//
// The assertion strings are distinctive gate copy that differs by language, so seeing the Chinese
// one can only mean the Chinese catalog was actually loaded (not a fallback to the key path).

import { test, expect } from '@/fixtures/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { openGate, openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'uilocale@example.com', password: 'correct-horse-battery-staple',
  handle: 'uilocale', fullName: 'UI Locale Owner',
};

// gate.hero.headline, per locale. Rendered as the gate's big headline. The en headline is now
// "Enter your code" (it was "This isn’t open"); the zh / fr / zh-HK catalogs still carry the old line.
const EN_HEADLINE = 'Enter your code';
const ZH_HEADLINE = '这里不对外开放';
const FR_HEADLINE = "Ce n'est pas ouvert";
// Hong Kong Traditional (owner, 2026-09-30: "i18n加一个港繁吧") — 這裏, not the Simplified 这里.
const ZH_HK_HEADLINE = '這裏不對外開放';

test.describe('G · the UI language lives in the URL and is switchable', () => {
  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), OWNER);
    // login only to complete the claim flow deterministically; the tests are anonymous/visitor.
    await loginAPI(request, OWNER.email, OWNER.password);
    await request.dispose();
  });

  test('`/gate` is English; `/zh/gate` is Chinese and the URL keeps the locale', async ({ page }) => {
    await openGate(page, '/gate');
    await expect(page.getByText(EN_HEADLINE, { exact: false }).first()).toBeVisible({ timeout: 15_000 });

    await openReader(page, '/zh/gate');
    await expect(page.getByText(ZH_HEADLINE, { exact: false }).first()).toBeVisible({ timeout: 15_000 });
    expect(page.url(), 'the chosen language stays in the URL').toContain('/zh/gate');

    // The mechanism is locale-agnostic — a third language (fr) proves it generalizes past en/zh.
    await openReader(page, '/fr/gate');
    await expect(page.getByText(FR_HEADLINE, { exact: false }).first()).toBeVisible({ timeout: 15_000 });
    expect(page.url()).toContain('/fr/gate');
  });

  test('`/zh-HK/gate` is Hong Kong Traditional, and the switcher offers it', async ({ page }) => {
    await openReader(page, '/zh-HK/gate');
    await expect(page.getByText(ZH_HK_HEADLINE, { exact: false }).first()).toBeVisible({ timeout: 15_000 });
    expect(page.url(), 'the region subtag stays in the URL').toContain('/zh-HK/gate');
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-HK');

    await openGate(page, '/en/gate');
    await expect(page.getByText(EN_HEADLINE, { exact: false }).first()).toBeVisible({ timeout: 15_000 });
    const sw = page.getByTestId('locale-switch');
    await sw.getByRole('button').first().click();
    await expect(sw.getByTestId('locale-opt-zh-HK')).toHaveText('繁體中文（香港）');
    await sw.getByTestId('locale-opt-zh-HK').click();
    await expect(page.getByText(ZH_HK_HEADLINE, { exact: false }).first()).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/zh-HK(\/|$)/);
  });

  test('the top-right switcher renders 中文 on click (no reload), and the choice persists',
    async ({ page }) => {
      // The switcher lives in the app TopBar (gate / readers). The index is a custom `home` page
      // now and doesn't carry the app TopBar, so drive the switcher from the gate.
      await openGate(page, '/gate');
      await expect(page.getByText(EN_HEADLINE, { exact: false }).first()).toBeVisible({ timeout: 15_000 });
      const sw = page.getByTestId('locale-switch');
      await expect(sw).toBeVisible({ timeout: 15_000 });

      // Open the disclosure, click 中文, and assert the Chinese headline appears WITHOUT a reload or
      // a second navigation. That is exactly what a user does — one click. The earlier version of
      // this test re-`goto`'d /gate before asserting Chinese, which masked that the click alone left
      // the page in English (a next/link soft nav changed only the URL + cookie).
      await sw.getByRole('button').first().click();
      await sw.getByTestId('locale-opt-zh').click();
      await expect(page.getByText(ZH_HEADLINE, { exact: false }).first()).toBeVisible({ timeout: 15_000 });
      await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/zh(\/|$)/);

      // Persistence: navigate to an UN-prefixed page — the cookie carries the language, so the gate
      // still comes up in Chinese even without a /zh prefix on this URL.
      await openGate(page, '/gate');
      await expect(page.getByText(ZH_HEADLINE, { exact: false }).first())
        .toBeVisible({ timeout: 15_000 });
    });
});
