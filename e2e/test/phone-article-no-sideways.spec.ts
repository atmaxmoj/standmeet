// phone-article-no-sideways.spec.ts —— on a phone an article scrolls down, never sideways (owner
// 2026-12-24: "没找到什么超宽的东西但是可以x轴移动文章部分"). Two things did it on the live site: a
// display formula wider than the column, and a reference's long URL, which does not break by itself.
//
// The formula still has to be readable to its end, so it slides inside its own box, and that box
// must not cut ∑'s limits (F-R-3).

import { test, expect } from '@/fixtures/test';
import type { Page, Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { publishEntry, seedPublicWiki } from '@/fixtures/corpus';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'phone-article@example.com', password: 'correct-horse-battery-staple',
  handle: 'phonearticle', fullName: 'Phone Article Owner',
};

const URL_WORD = `https://example.com/reports/${'a-very-long-path-segment'.repeat(5)}`;
const BODY = [
  'A formula wider than a phone:',
  '',
  '$$',
  '\\sum_{i=1}^{n} \\left( a_i + b_i + c_i + d_i \\right)^2 = \\frac{\\alpha + \\beta + \\gamma}{\\delta + \\epsilon} + \\int_0^1 f(x)\\,dx + \\int_1^2 g(x)\\,dx',
  '$$',
  '',
  `1. Someone. 2026. A report. [${URL_WORD}](${URL_WORD})`,
  '',
  'The last paragraph.',
].join('\n');

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.describe('phone · an article does not move sideways', () => {
  test.beforeAll(async ({ playwright }: { playwright: Playwright }) => { await seedArticles(playwright); });

  for (const path of ['/writings/wide-things', '/wiki/wide-things']) {
    test(path, async ({ page }) => {
      await openReader(page, path);
      const formula = page.locator('.katex-display').first();
      await expect(formula).toBeVisible({ timeout: 20_000 });
      expect(await slides(page), 'the article cannot be moved sideways').toBe(0);
      const box = await formula.evaluate((el) => {
        el.scrollLeft = 9999;
        return { slid: el.scrollLeft, cut: el.scrollHeight - el.clientHeight };
      });
      expect(box.slid, 'the formula slides in its own box').toBeGreaterThan(0);
      expect(box.cut, 'nothing of it is cut above or below').toBeLessThanOrEqual(0);
    });
  }
});

// slides —— how far the article column moves when it is pushed all the way right.
async function slides(page: Page): Promise<number> {
  return page.getByTestId('wiki-scroll').evaluate((el) => {
    el.scrollLeft = 9999;
    const moved = el.scrollLeft;
    el.scrollLeft = 0;
    return moved;
  });
}

async function seedArticles(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), OWNER);
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const token = await createAPIToken(request, csrf, 'phone-article');
  const sid = await initMCP(request, token);
  await callTool(request, token, sid, 'writing_create', {
    slug: 'wide-things', title: 'Wide things', excerpt: 'Wide things.', body_md: BODY,
    cover_headline: 'wide.', cover_hue: 'amber', tags: ['math'], publish: true,
  });
  const { wikiID } = await seedPublicWiki(request, token, sid, { title: 'Wide things', body: BODY, path: 'wide-things' });
  await publishEntry(request, token, sid, { genre: 'wiki', id: wikiID, excerpt: 'Wide things.' });
  await request.dispose();
}
