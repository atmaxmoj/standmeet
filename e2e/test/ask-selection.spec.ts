// ask-selection.spec.ts —— select words in an article, press "Ask <owner>", and the question is about
// exactly those words (docs/design/ask-selection.md; owner, 2026-12-25: "我可以在文章中圈词或者段落什么的，然后ask").
//
// RED before the feature: no button appears over a selection.

import { test, expect } from '@/fixtures/test';
import type { Browser, Locator, Page, Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { publishEntry, seedPublicWiki } from '@/fixtures/corpus';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import { enterCodeSession, openReader } from '@/fixtures/navigate';

const OWNER = {
  email: 'quote@example.com', password: 'correct-horse-battery-staple',
  handle: 'quoteowner', fullName: 'Nora Newcomer',
};
const CODE = 'QUOTE-001';
const ONE_TURN = 'QUOTE-ONE';
const ESSAY = 'quoted-essay';
const OTHER = 'other-essay';
const P20 = 'Paragraph 20 of the essay says something worth asking about.';
const P21 = 'Paragraph 21 of the essay says something worth asking about.';
const LAST = 'The last line of the essay.';
const WIDE = { width: 1800, height: 1000 };
const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 760 };

test.describe('ask about a selection', () => {
  test.beforeAll(async ({ playwright }: { playwright: Playwright }) => {
    test.setTimeout(120_000);
    await seed(playwright);
  });

  for (const viewport of [WIDE, DESK]) {
    test(`select, press, ask: the passage goes with the question (${viewport.width}px)`,
      async ({ page }) => { await askAboutPassage(page, viewport); });
  }

  test('a wiki note and a finished piece have it too', otherGenres);
  test('the button leaves with the selection, with Esc, and with the text', buttonLeaves);
  test('the last line of an essay, at the bottom of the window', lastLine);
  test('words outside the article do not offer it', outsideTheArticle);
  test('✕ drops the quote; a new selection replaces it; another essay forgets it', dropReplaceForget);
  test('a formula is quoted as its source, once', formulaSource);
  test('a long passage is cut', longPassage);
  test('no button where no question can be sent', nowhereToAsk);
  test('phone: the button stands above the ask bar, a thumb high', phoneButton);
});

async function askAboutPassage(page: Page, viewport: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(viewport);
  await enterCodeSession(page, CODE);
  await openReader(page, `/writings/${ESSAY}`);
  const passage = await dragOver(page, article(page).getByText(P20), article(page).getByText(P21));
  const ask = askButton(page);
  await expect(ask, 'named after the owner').toHaveText('Ask Nora');
  await expectInsideWindow(page, ask);
  await expectClearOf(ask, article(page).getByText(P21));

  const scroller = page.getByTestId('wiki-scroll');
  const top = await scroller.evaluate((el) => el.scrollTop);
  const turns = watchTurns(page);
  await ask.click();
  const quote = page.getByTestId('composer-quote');
  expect(squash(await quote.innerText()), 'the words that were selected').toContain(squash(passage));
  await expect(field(page), 'ready to type').toBeFocused();
  expect(await scroller.evaluate((el) => el.scrollTop), 'the essay did not move').toBe(top);
  await expect(ask, 'the button is done').toHaveCount(0);
  expect(turns, 'nothing is sent by the press').toHaveLength(0);

  await field(page).fill('what does it say?');
  await field(page).press('Enter');
  await expect(page.getByTestId('answer-body')).toBeVisible({ timeout: 15_000 });
  expect(squash(turns[0]!.replace(/^> ?/gm, '')), 'the passage, then the question')
    .toBe(squash(`${passage} what does it say?`));
  await expect(quote, 'the quote left with the question').toHaveCount(0);
  await expectAskedWithQuote(page, passage);
  await openReader(page, `/writings/${ESSAY}`);
  await expectAskedWithQuote(page, passage);
}

async function otherGenres({ page }: { page: Page }): Promise<void> {
  await page.setViewportSize(WIDE);
  await enterCodeSession(page, CODE);
  for (const [path, text] of [['/wiki/quoted-note', 'A note to quote from.'], ['/output/quoted-piece', 'A piece to quote from.']] as const) {
    await openReader(page, path);
    await article(page).getByText(text).click({ clickCount: 3 });
    await askButton(page).click();
    await expect(page.getByTestId('composer-quote')).toContainText(text);
    await page.getByTestId('composer-quote').getByRole('button').click();
  }
}

async function buttonLeaves({ page }: { page: Page }): Promise<void> {
  await onEssay(page);
  await article(page).getByText(P20).click({ clickCount: 3 });
  await expect(askButton(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(askButton(page), 'Esc').toHaveCount(0);

  await article(page).getByText(P20).click({ clickCount: 3 });
  await expect(askButton(page)).toBeVisible();
  await page.getByTestId('wiki-scroll').evaluate((el) => { el.scrollTop = 0; });
  await expect(askButton(page), 'the text scrolled away').toBeHidden();
  await article(page).getByText(P20).evaluate((el) => { el.scrollIntoView({ block: 'center' }); });
  await expect(askButton(page), 'and came back').toBeVisible();

  await article(page).getByText(P21).click();
  await expect(askButton(page), 'a click elsewhere').toHaveCount(0);
}

async function lastLine({ page }: { page: Page }): Promise<void> {
  await onEssay(page, DESK);
  const last = article(page).getByText(LAST);
  await last.evaluate((el) => { el.scrollIntoView({ block: 'end' }); });
  await last.click({ clickCount: 3 });
  await expectInsideWindow(page, askButton(page));
  await expectClearOf(askButton(page), last);
  await askButton(page).click();
  await expect(page.getByTestId('composer-quote')).toContainText(LAST);
}

async function outsideTheArticle({ page }: { page: Page }): Promise<void> {
  await onEssay(page);
  await field(page).fill('hello');
  await field(page).press('Enter');
  await expect(page.getByTestId('answer-body')).toBeVisible({ timeout: 15_000 });
  for (const [name, spot] of [
    ['an answer', page.getByTestId('answer-body')],
    ['the title', page.getByRole('heading', { level: 1 })],
  ] as const) {
    await spot.click({ clickCount: 3 });
    expect(await page.evaluate(() => String(getSelection())), `${name} is selected`).not.toBe('');
    await expect(askButton(page), name).toHaveCount(0);
  }
}

async function dropReplaceForget({ page }: { page: Page }): Promise<void> {
  await onEssay(page);
  const quote = page.getByTestId('composer-quote');
  await article(page).getByText(P20).click({ clickCount: 3 });
  await askButton(page).click();
  await field(page).fill('half a question');
  await article(page).getByText(P21).click({ clickCount: 3 });
  await askButton(page).click();
  await expect(quote).toHaveCount(1);
  await expect(quote).toContainText(P21);
  await expect(field(page), 'what was typed stays').toHaveValue('half a question');

  await quote.getByRole('button').click();
  await expect(quote).toHaveCount(0);
  await expect(field(page), 'focus is not lost').toBeFocused();
  const turns = watchTurns(page);
  await field(page).press('Enter');
  await expect.poll(() => turns.length).toBe(1);
  expect(turns[0]).toBe('half a question');

  await article(page).getByText(P20).click({ clickCount: 3 });
  await askButton(page).click();
  await expect(quote).toHaveCount(1);
  await page.getByTestId('wiki-toc').getByRole('link', { name: 'Another Essay' }).click();
  await expect(page.getByText('Nothing to see here.')).toBeVisible();
  await expect(quote, 'it belonged to the essay that was left').toHaveCount(0);
}

async function formulaSource({ page }: { page: Page }): Promise<void> {
  await onEssay(page);
  // Dragged, not triple-clicked: Chrome ends a triple click at the formula.
  const line = article(page).getByText('The energy is');
  await line.evaluate((el) => { el.scrollIntoView({ block: 'center' }); });
  const b = await boxOf(line);
  await page.mouse.move(b.x + 1, b.y + 14);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - 2, b.y + 14, { steps: 8 });
  await page.mouse.up();
  await askButton(page).click();
  await expect(page.getByTestId('composer-quote').locator('blockquote')).toHaveText('The energy is $E=mc^2$ at rest.');
}

async function longPassage({ page }: { page: Page }): Promise<void> {
  await onEssay(page);
  await article(page).getByText('Paragraph 1 of').evaluate((el) => {
    const body = el.parentElement!;
    getSelection()!.selectAllChildren(body);
  });
  await askButton(page).click();
  const text = await page.getByTestId('composer-quote').locator('blockquote').textContent();
  expect(text!.length, 'at most 2,000 characters and the mark').toBeLessThanOrEqual(2001);
  expect(text!.endsWith('…')).toBe(true);
}

async function nowhereToAsk({ page, browser }: { page: Page; browser: Browser }): Promise<void> {
  // No code, and this owner has no public model: the chat waits for a key.
  const stranger = await (await browser.newContext({ viewport: WIDE })).newPage();
  await openReader(stranger, `/writings/${ESSAY}`);
  await article(stranger).getByText(P20).click({ clickCount: 3 });
  expect(await stranger.evaluate(() => String(getSelection()))).toContain('Paragraph 20');
  await expect(askButton(stranger)).toHaveCount(0);
  await stranger.context().close();

  // A code whose one question is used.
  await page.setViewportSize(WIDE);
  await enterCodeSession(page, ONE_TURN);
  await openReader(page, `/writings/${ESSAY}`);
  await field(page).fill('the only one');
  await field(page).press('Enter');
  await expect(page.getByTestId('limit-reached')).toBeVisible({ timeout: 15_000 });
  await article(page).getByText(P20).click({ clickCount: 3 });
  await expect(askButton(page)).toHaveCount(0);
}

async function phoneButton({ browser }: { browser: Browser }): Promise<void> {
  const page = await phone(browser);
  await enterCodeSession(page, CODE);
  await openReader(page, `/writings/${ESSAY}`);
  const from = article(page).getByText(P20);
  await from.evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
    getSelection()!.selectAllChildren(el);
  });
  const ask = askButton(page);
  await expect(ask).toBeVisible();
  const [b, bar] = [await boxOf(ask), await boxOf(page.getByTestId('reader-chat'))];
  expect(b.height).toBeGreaterThanOrEqual(44);
  expect(bar.y - (b.y + b.height), 'right above the bar').toBeGreaterThanOrEqual(0);
  expect(bar.y - (b.y + b.height), 'right above the bar').toBeLessThanOrEqual(24);
  expect(Math.abs(b.x + b.width / 2 - PHONE.width / 2), 'in the middle').toBeLessThanOrEqual(2);
  await ask.tap();
  await expect(page.getByTestId('composer-quote')).toContainText(P20);
  await expect(field(page)).toBeFocused();
  expect((await boxOf(page.getByTestId('composer-quote').getByRole('button'))).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
  await page.context().close();
}

function askButton(page: Page): Locator { return page.getByTestId('ask-selection'); }
// article —— the reading column. Next streams a hidden second copy of the page outside it for a moment.
function article(page: Page): Locator { return page.getByTestId('wiki-scroll'); }
function field(page: Page): Locator { return page.getByTestId('reader-chat').getByTestId('chat-input-field'); }
function squash(s: string): string { return s.replace(/\s+/g, ' ').trim(); }

async function onEssay(page: Page, viewport = WIDE): Promise<void> {
  await page.setViewportSize(viewport);
  await enterCodeSession(page, CODE);
  await openReader(page, `/writings/${ESSAY}`);
  await expect(field(page)).toBeVisible();
}

async function phone(browser: Browser): Promise<Page> {
  return (await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true })).newPage();
}

// watchTurns —— the text of each question this page sends from now on.
function watchTurns(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (r) => {
    r.url().endsWith('/api/v1/agent/turn') && sent.push((r.postDataJSON() as { user_message: string }).user_message);
  });
  return sent;
}

// dragOver —— a hand's drag from the first paragraph into the second; the text it selected.
async function dragOver(page: Page, from: Locator, to: Locator): Promise<string> {
  await from.evaluate((el) => { el.scrollIntoView({ block: 'center' }); });
  const [a, b] = [await boxOf(from), await boxOf(to)];
  await page.mouse.move(a.x + 40, a.y + 12);
  await page.mouse.down();
  await page.mouse.move(b.x + 180, b.y + 12, { steps: 8 });
  await expect(askButton(page), 'not while the mouse is still down').toHaveCount(0);
  await page.mouse.up();
  const text = await page.evaluate(() => String(getSelection()));
  expect(text).toContain('Paragraph 21');
  return text;
}

async function expectAskedWithQuote(page: Page, passage: string): Promise<void> {
  const asked = page.getByTestId('visitor-question').last();
  expect(squash(await asked.locator('blockquote').innerText())).toBe(squash(passage));
  await expect(asked.locator('p').last(), 'the question on its own').toHaveText('what does it say?');
}

async function boxOf(l: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  await expect(l).toBeVisible();
  return (await l.boundingBox())!;
}

async function expectInsideWindow(page: Page, l: Locator): Promise<void> {
  const [b, win] = [await boxOf(l), page.viewportSize()!];
  expect(Math.min(b.x, b.y), 'inside the window').toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(win.width);
  expect(b.y + b.height).toBeLessThanOrEqual(win.height);
}

// expectClearOf —— the button does not lie on the line that was selected.
async function expectClearOf(l: Locator, line: Locator): Promise<void> {
  const [b, t] = [await boxOf(l), await boxOf(line)];
  const first = t.y + 24; // the drag ends on the paragraph's first line
  expect(b.y >= first || b.y + b.height <= t.y, `button ${b.y}..${b.y + b.height}, text ${t.y}..${first}`).toBe(true);
}

async function seed(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), OWNER);
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const token = await createAPIToken(request, csrf, 'quote-seed');
  const sid = await initMCP(request, token);
  const body = [
    ...Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1} of the essay says something worth asking about.`),
    'The energy is $E=mc^2$ at rest.', LAST,
  ].join('\n\n');
  await callTool(request, token, sid, 'writing_create',
    { slug: ESSAY, title: 'Quoted Essay', excerpt: 'x', body_md: body, tags: ['q'], publish: true });
  await callTool(request, token, sid, 'writing_create',
    { slug: OTHER, title: 'Another Essay', excerpt: 'x', body_md: 'Nothing to see here.', tags: ['q'], publish: true });
  const { wikiID } = await seedPublicWiki(request, token, sid, { body: 'A note to quote from.', title: 'Quoted Note' });
  await publishEntry(request, token, sid, { genre: 'wiki', id: wikiID, excerpt: 'q.' });
  const raw = await callTool<{ id: string }>(request, token, sid, 'corpus.create',
    { genre: 'raw', body: 'A piece to quote from.', source: 'mcp:e2e', tags: [] });
  const wiki = await callTool<{ id: string }>(request, token, sid, 'corpus.promote',
    { genre: 'raw', id: raw.id, title: 'Quoted Piece', tags: [] });
  const out = await callTool<{ id: string }>(request, token, sid, 'corpus.promote',
    { genre: 'wiki', id: wiki.id, title: 'Quoted Piece', tags: [] });
  await publishEntry(request, token, sid, { genre: 'output', id: out.id });
  await createCode(request, csrf, { code: CODE, label: 'Quote' });
  await createCode(request, csrf, { code: ONE_TURN, label: 'One', max_turns_per_session: 1 });
  await request.dispose();
}
