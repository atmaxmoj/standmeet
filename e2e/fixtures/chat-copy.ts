// chat-copy.ts —— one press puts the whole conversation on the clipboard, ready to paste to someone.

import { expect, type Locator, type Page } from '@playwright/test';

import { scriptMockReplyText } from '@/fixtures/mock-llm-script';

const TURNS = [
  { q: 'What did you build first?', reply: 'A Kafka ETL, from scratch.', pasted: 'A Kafka ETL, from scratch.' },
  // The vault's own link syntax never reaches a visitor, on the page or in what they paste.
  { q: 'And after that?', reply: 'Integrations, see [[work/delivery|the delivery work]].\n\nThen this site.',
    pasted: 'Integrations, see the delivery work.\n\nThen this site.' },
];

/** The page's context must hold the clipboard-read permission. */
export async function expectCopiesConversation(page: Page, chat: Locator): Promise<void> {
  const copy = chat.getByTestId('chat-copy');
  const input = chat.getByTestId('chat-input-field');
  await expect(input).toBeVisible({ timeout: 15_000 });
  await expect(copy, 'nothing to copy yet').toHaveCount(0);
  for (const [i, turn] of TURNS.entries()) {
    const tag = await scriptMockReplyText(page.request, turn.reply);
    await input.fill(`${turn.q}${tag}`);
    await input.press('Enter');
    await expect(chat.getByTestId('answer-body')).toHaveCount(i + 1, { timeout: 30_000 });
  }

  await expect(copy, 'in reach at the end of the conversation').toBeInViewport();
  await copy.click();
  await expect(chat.getByTestId('chat-copy-status')).toHaveText('copied');

  const text = await page.evaluate(() => navigator.clipboard.readText());
  const at = TURNS.flatMap((t) => [`you: ${t.q}`, t.pasted]).map((s) => {
    expect(text, 'the clipboard holds the conversation').toContain(s);
    return text.indexOf(s);
  });
  expect(at, 'question, answer, turn after turn').toEqual([...at].sort((a, b) => a - b));
}
