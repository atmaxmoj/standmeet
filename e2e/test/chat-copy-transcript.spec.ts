// chat-copy-transcript.spec.ts —— a visitor takes the conversation away with one press.
//
// Owner request (2026-12-25): "聊天后有个很快捷的复制键能把整个的transcript弄到剪贴板上 … 我就想快速分享那种".
// The chat could already write a summary; sharing it as it was meant selecting the whole page by hand.
// The room is one surface; the reader's rail (the inline chat) is in wiki-public-chat.spec.ts.

import { test } from '@/fixtures/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import { expectCopiesConversation } from '@/fixtures/chat-copy';
import { createCode } from '@/fixtures/codes';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { enterCodeSession } from '@/fixtures/navigate';

const OWNER = {
  email: 'chat-copy@example.com', password: 'correct-horse-battery-staple',
  handle: 'chatcopy', fullName: 'Chat Copy Owner',
};
const CODE = 'CHATCOPY-001';

test.describe('chat · copy the whole conversation', () => {
  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), OWNER);
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    await createCode(request, csrf, { code: CODE, label: 'copy' });
    await request.dispose();
  });

  for (const [where, viewport] of [
    ['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }],
  ] as const) {
    test(`room, ${where}: one press copies every question and answer`, async ({ browser }) => {
      test.setTimeout(90_000);
      const context = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] });
      const page = await context.newPage();
      await enterCodeSession(page, CODE);
      await expectCopiesConversation(page, page.getByTestId('chatroom'));
      // For a human to judge the look of the line under the input.
      await page.screenshot({ path: `manual-runs/chat-copy-${where}.png` });
      await context.close();
    });
  }
});
