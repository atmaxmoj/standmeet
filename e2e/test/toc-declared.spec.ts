// toc-declared.spec.ts —— an author declares a table of contents once and the page collects its own
// sections (docs/design/toc.md): `[toc]` in Markdown, `<Toc />` in a microsite.
//
// What a visitor gets, on both surfaces: the list is there without JavaScript, each entry lands on
// its heading without a reload, and the list is one line that stays on screen as the page scrolls.

import { test, expect } from '@/fixtures/test';
import type { Browser, Locator, Page } from '@playwright/test';

import { seedWiki } from '@/fixtures/corpus';
import { callTool } from '@/fixtures/mcp';
import { publishPage } from '@/fixtures/microsite-rig';
import { openReader } from '@/fixtures/navigate';
import { setPublished, setupRetrievalOwner, type RetrievalOwner } from '@/fixtures/retrieval';

const PHONE = { width: 390, height: 760 };
const FILLER = Array.from({ length: 6 }, (_, i) =>
  `Paragraph ${i + 1} gives the page something to scroll past, long enough to wrap on any screen it is read on, phone or desk.`);
const LONG = 'From one server to no single point of failure, and what each of the steps cost us';

// The same title twice, a Chinese title, inline markup, and a third-level heading. The declaration
// has no blank line after it: a line holding only [toc] is enough.
const SECTIONS = ['## Why it works', '### The first step', `## ${LONG}`, '## 第二部分：可用性', '## Why it works', '## The `code` in a title'];
const TITLES = ['Why it works', 'The first step', LONG, '第二部分：可用性', 'Why it works', 'The code in a title'];
const ESSAY = ['The opening paragraph.', '', ...SECTIONS.flatMap((s) => [s, '', ...FILLER.flatMap((p) => [p, ''])])].join('\n');

const BILINGUAL = [
  '> [!i18n]',
  '> > [!lang] en',
  '> > [toc]',
  '> > ',
  '> > English opening.',
  '> > ',
  '> > ## Alpha',
  '> > English alpha.',
  '> > ',
  '> > ## Beta',
  '> > English beta.',
  '>',
  '> > [!lang] zh',
  '> > [toc]',
  '> > ',
  '> > 中文开头。',
  '> > ',
  '> > ## 甲',
  '> > 中文甲。',
].join('\n');

const section = (title: string, attrs = '', inner = '') =>
  `<Section title=${JSON.stringify(title)} ${attrs}>${FILLER.map((p) => `<p>${p}</p>`).join('')}${inner}</Section>`;
const microsite = (extra = '') => `
import { CorpusWidget, Doc, Section, Sub, Toc } from '@standmeet/sdk';
function Wrapped() { return ${section('第二部分：可用性')}; }
export default function App() {
  return <main style={{ maxWidth: 760, margin: '0 auto', padding: '0 24px' }}><h1>A letter</h1><Doc>
    <Toc />
    <p>The opening paragraph.</p>
    ${section('Why it works', '', `<Sub title="The first step">${FILLER.map((p) => `<p>${p}</p>`).join('')}</Sub>`)}
    ${section(LONG, 'short="Availability"')}
    <Wrapped />
    ${section('Why it works')}
    ${extra}
  </Doc><CorpusWidget />{/* room under the last section: a page cannot scroll past its end */}
  <div style={{ height: 800 }} /></main>;
}`;
const SITE_TITLES = ['Why it works', 'The first step', 'Availability', '第二部分：可用性', 'Why it works'];

let O: RetrievalOwner;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ playwright }) => {
  test.setTimeout(120_000);
  O = await setupRetrievalOwner(playwright, 'tocowner');
  await essay('with-toc', `[toc]\n${ESSAY}`);
  await essay('without-toc', ESSAY);
  const note = await seedWiki(O.request, O.apiToken, O.sid, { title: 'Two Sides', path: 'two-sides', body: BILINGUAL });
  await setPublished(O.request, O.csrf, note.wikiID, true);
});

test.afterAll(async () => { await O.request.dispose(); });

async function essay(slug: string, body: string): Promise<void> {
  await callTool(O.request, O.apiToken, O.sid, 'writing_create', {
    slug, title: 'An essay', excerpt: 'A line.', body_md: body, cover_headline: 'an essay', cover_hue: 'amber',
    tags: [], publish: true,
  });
}

const toc = (page: Page): Locator => page.getByRole('navigation', { name: /^(Contents|目录)$/ });
const headings = (page: Page): Locator => page.locator('h2[id], h3[id]');
const top = async (l: Locator): Promise<number> => (await l.boundingBox())?.y ?? NaN;
const height = async (l: Locator): Promise<number> => (await l.boundingBox())?.height ?? NaN;

// readWithoutJS —— the page as a crawler or a reader with scripts off has it.
async function readWithoutJS(browser: Browser, path: string, titles: string[]): Promise<void> {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await openReader(page, path);
  await expect(toc(page), 'one table of contents').toHaveCount(1);
  await toc(page).locator('summary').click();
  await expect(toc(page).getByRole('listitem').getByRole('link'), 'every section, in order').toHaveText(titles);
  await context.close();
}

// followEveryEntry —— each entry brings its own heading to the top of the view, with nothing over it.
async function followEveryEntry(page: Page, count: number): Promise<void> {
  const loads: string[] = [];
  page.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) loads.push(r.url()); });
  const links = toc(page).getByRole('link');
  for (let i = 0; i < count; i += 1) {
    await toc(page).locator('summary').click();
    await expect(links).toHaveCount(count);
    await links.nth(i).click();
    await expect(links, 'a choice puts the list away').toHaveCount(0);
    const target = headings(page).nth(i);
    await expect.poll(async () => top(target), { message: `entry ${i} brings heading ${i} up` }).toBeLessThan(160);
    expect(await top(target), 'and not past the top edge').toBeGreaterThan(0);
    expect(await target.evaluate((h) => {
      const words = document.createRange();
      words.selectNodeContents(h);
      const box = words.getBoundingClientRect();
      return h.contains(document.elementFromPoint(box.left + 30, box.top + 8));
    }), 'nothing covers the heading').toBe(true);
  }
  expect(loads, 'the page never reloaded').toEqual([]);
}

// closedLineOnPhone —— one line, tall enough for a thumb; open, every entry is whole and the page
// does not slide sideways.
async function closedLineOnPhone(page: Page, count: number): Promise<void> {
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  const line = toc(page).locator('summary');
  await expect(line).toContainText(String(count));
  await expect(toc(page).getByRole('link'), 'closed until tapped').toHaveCount(0);
  expect(await height(toc(page)), 'one line').toBeLessThanOrEqual(48);
  expect(await height(line), 'a thumb can hit it').toBeGreaterThanOrEqual(44);
  expect(await width(), 'closed: no sideways scroll').toBeLessThanOrEqual(PHONE.width);
  await line.click();
  const links = toc(page).getByRole('link');
  await expect(links).toHaveCount(count);
  for (const link of await links.all()) {
    expect(await height(link), 'a thumb can hit each entry').toBeGreaterThanOrEqual(44);
    expect(await link.evaluate((a) => a.scrollWidth <= a.clientWidth), 'the entry is not cut').toBe(true);
  }
  expect(await width(), 'open: no sideways scroll').toBeLessThanOrEqual(PHONE.width);
  await line.click();
}

// staysOnScreen —— far down the page the line is still at the top of the reading area. Opening it
// there moves no text; Escape or a tap beside the list puts it away.
async function staysOnScreen(page: Page): Promise<void> {
  const [line, links, last] = [toc(page).locator('summary'), toc(page).getByRole('link'), headings(page).last()];
  await last.scrollIntoViewIfNeeded();
  await expect(line, 'still there far down the page').toBeInViewport({ ratio: 1 });
  expect(await top(line), 'at the top').toBeLessThan(100);
  // Owner, 2026-12-25: a line in the page's own color reads as a rule between paragraphs.
  const ink = await last.evaluate((h) => getComputedStyle(h).color);
  await expect(line, 'a solid bar in the color of the text').toHaveCSS('background-color', ink);
  const before = await top(last);
  await line.click();
  await expect(links.first()).toBeInViewport();
  expect(await top(last), 'the text stays where it was').toBe(before);
  await expect(toc(page).getByRole('list'), 'the text does not show through the list')
    .not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.keyboard.press('Escape');
  await expect(links, 'Escape closes it').toHaveCount(0);
  await line.click();
  const list = (await toc(page).getByRole('list').boundingBox())!;
  await page.mouse.click(list.x + 40, list.y + list.height + 20);
  await expect(links, 'a tap beside it closes it').toHaveCount(0);
}

test.describe('Markdown · [toc]', () => {
  test('an essay lists its headings without JavaScript', async ({ browser }) => {
    await readWithoutJS(browser, '/writings/with-toc', TITLES);
  });

  test('every entry lands on its own heading, and the list stays on screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openReader(page, '/writings/with-toc');
    await followEveryEntry(page, TITLES.length);
    await staysOnScreen(page);
  });

  test('on a phone it is one line, and the essay starts one line lower at most', async ({ page }) => {
    await page.setViewportSize(PHONE);
    const measure = async (slug: string) => {
      await openReader(page, `/writings/${slug}`);
      const body = page.getByTestId('writing-article-body');
      return {
        start: await top(body.getByText('The opening paragraph.')),
        titles: await body.locator('h2, h3').evaluateAll((hs) => hs.map((h) => h.getBoundingClientRect().height)),
      };
    };
    const plain = await measure('without-toc');
    await expect(toc(page), 'nothing was declared, nothing is shown').toHaveCount(0);
    const declared = await measure('with-toc');
    expect(declared.start - plain.start, 'the declaration costs one line').toBeLessThanOrEqual(48);
    expect(declared.titles, 'a collected heading keeps its height').toEqual(plain.titles);
    await closedLineOnPhone(page, TITLES.length);
    await staysOnScreen(page);
    await followEveryEntry(page, TITLES.length);
  });

  test('a bilingual note lists the headings of the language being read', async ({ page }) => {
    await openReader(page, '/wiki/two-sides');
    await toc(page).locator('summary').click();
    await expect(toc(page).getByRole('listitem')).toHaveText(['Alpha', 'Beta']);
    await openReader(page, '/wiki/two-sides?lang=zh');
    await toc(page).locator('summary').click();
    await expect(toc(page).getByRole('listitem')).toHaveText(['甲']);
  });

  test('the mark itself is never shown: not in the text, not in the summary a search engine reads', async ({ page }) => {
    for (const path of ['/writings/with-toc', '/wiki/two-sides', '/wiki/two-sides?lang=zh', '/wiki']) {
      await openReader(page, path);
      await expect(page.locator('body'), path).not.toContainText(/\[toc\]/i);
      const summaries = await page.locator('meta[name="description"], meta[property="og:description"]')
        .evaluateAll((ms) => ms.map((m) => m.getAttribute('content')).join(' '));
      expect(summaries, `${path} summary`).not.toMatch(/\[toc\]/i);
    }
  });
});

test.describe('microsite · <Toc />', () => {
  test('the page collects its sections, and one more section is one more entry', async ({ browser, page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && /hydrat/i.test(m.text())) errors.push(m.text()); });

    await publishPage(O.request, O.csrf, 'letter', microsite());
    await readWithoutJS(browser, '/p/letter', SITE_TITLES);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openReader(page, '/p/letter');
    await followEveryEntry(page, SITE_TITLES.length);
    await expect(headings(page).nth(2), 'the heading keeps its full title').toContainText(LONG);

    await page.setViewportSize(PHONE);
    await openReader(page, '/p/letter');
    await closedLineOnPhone(page, SITE_TITLES.length);
    await followEveryEntry(page, SITE_TITLES.length);
    await staysOnScreen(page);

    const card = page.getByTestId('corpus-widget').getByRole('button').first();
    await card.click();
    await expect(page.getByTestId('corpus-widget')).toContainText('English opening.');
    await expect(page.getByTestId('corpus-widget')).not.toContainText('[toc]');

    await publishPage(O.request, O.csrf, 'letter', microsite(section('One more')));
    await readWithoutJS(browser, '/p/letter', [...SITE_TITLES, 'One more']);
    expect(errors, 'the browser takes over the same HTML').toEqual([]);
  });
});
