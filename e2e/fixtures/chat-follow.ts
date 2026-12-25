// chat-follow.ts —— does a chat keep its newest answer on screen, and does it leave a reader who
// scrolled up alone? Asked the same way of every surface that hosts the inline chat.

import { expect, type Locator, type Page } from '@playwright/test';

import { scriptMockReplyText } from '@/fixtures/mock-llm-script';

const LINES = 40;
const LONG = Array.from({ length: LINES }, (_, i) => `Follow line ${i + 1} of a long answer.`).join('\n\n');

async function send(page: Page, chat: Locator, delayMs = 0): Promise<void> {
  const tag = await scriptMockReplyText(page.request, LONG, { delayMs });
  const input = chat.getByTestId('chat-input-field');
  await input.fill(`a long one please${tag}`);
  await input.press('Enter');
}

const line = (chat: Locator, answer: number, n: number): Locator =>
  chat.getByTestId('answer-body').nth(answer).getByText(`Follow line ${n} of a long answer.`, { exact: true });

/** Two answers, each taller than the screen: the end of each one is on screen when it lands. */
export async function expectChatFollows(page: Page, chat: Locator): Promise<void> {
  for (const turn of [0, 1]) {
    await send(page, chat);
    await expect(line(chat, turn, LINES), `the end of answer ${turn + 1}`).toBeInViewport({ timeout: 30_000 });
    await expect(chat.getByTestId('chat-input-field'), 'the input stays on screen').toBeInViewport();
  }
}

/** The reader goes back up while the next answer is on its way: it lands without pulling them down. */
export async function expectReaderNotPulledDown(page: Page, chat: Locator): Promise<void> {
  await send(page, chat, 4_000);
  await expect(chat.getByTestId('answer-body')).toHaveCount(2);
  await line(chat, 1, LINES).hover();
  await page.mouse.wheel(0, -900);
  await expect(line(chat, 1, LINES)).not.toBeInViewport();
  await expect(line(chat, 2, LINES), 'the third answer landed').toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(300);
  await expect(line(chat, 2, LINES), 'the reader is left where they were').not.toBeInViewport();
}
