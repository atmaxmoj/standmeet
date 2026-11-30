// nav-page-vs-pages.spec.ts -- every admin nav entry lands on a section whose heading is the
// label you clicked.
//
// History: this file used to guard the two confusable "page(s)" entries -- slug `page` ("public
// page", the built-in landing page) vs slug `microsites` ("pages", the microsites at /p/{slug}).
// The homepage is now a microsite, so the built-in `page` entry (and its editor) is gone -- the
// confusion is resolved by removal, and that describe with it.
//
// What remains is F-N-3's lesson, which is the durable one: a guard that only reads the nav
// LABELS stops at the door -- once the signs were renamed, the headings BEHIND them stayed wrong
// and the guard stayed green. So this walks the whole nav: click each entry, and the destination's
// own heading (data-testid="section-title") must state that entry's label.

import { test, expect } from '@/fixtures/test';
import type { Page } from '@playwright/test';

import { revealAdminNavItem } from '@/fixtures/navigate';
import { claimFreshOwner } from '@/fixtures/seed';

const OWNER = {
  email: 'nav-labels@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'navlabels',
  fullName: 'Nav Labels Owner',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

const NAV_ENTRIES: readonly { slug: string; label: string }[] = [
  // "today" is its group's only section, so its sign is the group head itself.
  { slug: 'dashboard', label: 'today' },
  { slug: 'raw', label: 'inbox' },
  { slug: 'wiki', label: 'notes' },
  { slug: 'subjectivity', label: 'how I think' },
  { slug: 'writings', label: 'essays' },
  { slug: 'output', label: 'outputs' },
  { slug: 'microsites', label: 'pages' },
  { slug: 'assets', label: 'files' },
  { slug: 'data', label: 'page data' },
  { slug: 'conversations', label: 'conversations' },
  { slug: 'codes', label: 'codes & your link' },
  { slug: 'roles', label: 'roles' },
  { slug: 'prompts', label: 'prompts' },
  { slug: 'requests', label: 'requests' },
  { slug: 'preview', label: 'see it as a visitor' },
  { slug: 'sources', label: 'where jobs come from' },
  { slug: 'listings', label: "today's jobs" },
  { slug: 'drafts', label: 'drafts' },
  { slug: 'applications', label: 'sent' },
  { slug: 'skills', label: 'skills' },
  { slug: 'suppliers', label: 'services' },
  { slug: 'api-mcp', label: 'connect Claude' },
  { slug: 'obsidian', label: 'obsidian' },
  { slug: 'ip-bans', label: 'blocked networks' },
  { slug: 'account', label: 'account' },
  { slug: 'system', label: 'system' },
];

// headingToWaitPast —— the heading a click on this entry must replace. If the page is already this
// entry's (its group's head opened it), the click changes nothing and the heading to wait past is
// still the one from before the group was opened.
async function headingToWaitPast(page: Page, slug: string, before: string): Promise<string> {
  if (new RegExp(`/admin/${slug}$`).test(page.url())) return before;
  const title = page.getByTestId('section-title');
  return (await title.count()) > 0 ? (await title.innerText()).trim() : before;
}

test.describe('admin · the destination titles itself with the label you clicked', () => {
  test.beforeAll(async ({ playwright }) => { await claimFreshOwner(playwright, OWNER); });

  test('every nav entry lands on a section whose heading is that entry’s label',
    async ({ adminPage: page }) => {
      test.setTimeout(180_000);
      const mismatches: string[] = [];
      let previous = '';

      for (const entry of NAV_ENTRIES) {
        // The sidebar lists a section only while its group is open: open the group (and the
        // advanced disclosure) the way a person does. Opening a group lands on its first section,
        // so the heading on screen may have changed already; the "previous" heading to wait past
        // is the one showing now, unless this entry IS the page the group's head just opened.
        const nav = await revealAdminNavItem(page, entry.slug);
        await expect(nav, `nav entry ${entry.slug} must exist`).toBeVisible();
        previous = await headingToWaitPast(page, entry.slug, previous);
        // The screen's own text is the source of truth for the label (the table's copy
        // is transcribed by me, and a transcription error should surface right here).
        expect(
          (await nav.innerText()).trim(),
          `the nav label for ${entry.slug} moved — update this table`,
        ).toBe(entry.label);

        await nav.click();
        const title = page.getByTestId('section-title');
        await expect(title, `a heading must render after clicking "${entry.label}"`)
          .toBeVisible({ timeout: 15_000 });
        // Switching sections is a client-side navigation: wait until the heading is no
        // longer the previous section's text before reading it (otherwise you'd read a
        // stale leftover).
        await expect.poll(
          async () => (await title.innerText()).trim(),
          { message: `heading after clicking "${entry.label}"`, timeout: 15_000 },
        ).not.toBe(previous);
        const heading = (await title.innerText()).trim();
        previous = heading;
        // innerText carries CSS text-transform (the today kicker is set in capitals): the word is
        // what must match, not its case.
        if (heading.toLowerCase() !== entry.label.toLowerCase()) mismatches.push(`"${entry.label}" → "${heading}"`);
      }

      expect(
        mismatches,
        `an owner navigates by clicking: the biggest word on the destination must be the word on the sign.\n`
        + `these say something else: ${mismatches.join(' · ')}`,
      ).toEqual([]);
    });
});
