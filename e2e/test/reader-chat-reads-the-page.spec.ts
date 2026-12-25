// reader-chat-reads-the-page.spec.ts —— the chat beside an essay answers from that essay.
//
// Prod, 2026-12-25: the owner asked the chat beside their own essay about something it says, and was
// told four times that the essay does not say it. Three faults, one per test:
//   - the turn carried only the title and an address no tool can open ("/writing/<slug>");
//   - corpus_read stripped the markdown first, and with code fences inside the language panes the
//     strip deleted the prose BETWEEN the fences: 11 KB of an 82 KB essay came back;
//   - a turn's page text has to obey the same grant as a read.
//
// Observation point: the mock gateway's record of what the model was sent, and the read itself.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { execSQL, findSetupToken, resetInstance } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';
import {
  gatewayRequestExists, resetGatewayRequests, scriptMockReplyText,
} from '@/fixtures/mock-llm-script';
import { openReader } from '@/fixtures/navigate';
import { createProvider } from '@/fixtures/providers';
import { createRole } from '@/fixtures/roles';
import { issueSession, type VisitorSession } from '@/fixtures/visitor';

const BACKEND = process.env['BACKEND_URL'] ?? 'http://localhost:8000';
const OWNER = {
  email: 'readspage@example.com', password: 'correct-horse-battery-staple',
  handle: 'readspage', fullName: 'Reads Page Owner',
};
const SLUG = 'two-conditions';
const WIKI_ONLY = 'WIKI-ONLY-1';
const EN = 'EN-BETWEEN-FENCES it recurs often and it stays stable';
const ZH = 'ZH-BETWEEN-FENCES 频繁出现，稳定复现';

const pane = (lang: string, prose: string): string => [
  `> > [!lang] ${lang}`, '> >',
  '> > ```mermaid', '> > graph LR; A-->B', '> > ```', '> >',
  `> > ${prose}`, '> >',
  '> > ```mermaid', '> > graph LR; C-->D', '> > ```', '> >',
  `> > After the second diagram in ${lang}.`,
].join('\n');
const BODY = ['> [!i18n]', '>', pane('en', EN), '>', pane('zh', ZH)].join('\n');

test.describe('the reader chat answers from the page it sits on', () => {
  let request: APIRequestContext;

  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    request = await playwright.request.newContext();
    await claim(request, findSetupToken(), OWNER);
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    // A public provider, so a visitor without a code gets the chat itself, not the key offer.
    const pub = await createProvider(request, csrf, {
      label: 'public', provider: 'deepseek', endpoint: 'http://llm-gateway:9300',
      model: 'model-public', key: 'sk-public',
    });
    execSQL(`UPDATE roles SET provider_id='${pub.id}' WHERE name='public'`);
    const token = await createAPIToken(request, csrf, 'reads-page');
    const sid = await initMCP(request, token);
    await callTool(request, token, sid, 'writing_create', {
      slug: SLUG, title: 'Two Conditions', excerpt: 'x', body_md: BODY, tags: [], publish: true,
    });
    const role = await createRole(request, csrf, {
      name: 'wiki-only', description: 'wiki only', corpus_uris: ['wiki://**'],
    });
    await createCode(request, csrf, { code: WIKI_ONLY, label: 'k', assumed_role_id: role.id });
  });
  test.beforeEach(async () => { await resetGatewayRequests(request); });
  test.afterAll(async () => { await request.dispose(); });

  test('asking beside the essay sends the essay to the model', async ({ page }) => {
    const tag = await scriptMockReplyText(page.request, 'Two conditions.');
    await openReader(page, `/writings/${SLUG}`);
    const chat = page.getByTestId('reader-chat');
    await chat.getByTestId('chat-input-field').fill(`what are the two conditions?${tag}`);
    await chat.getByTestId('chat-input-field').press('Enter');
    await expect(chat.getByTestId('answer-body')).toContainText('Two conditions.', { timeout: 20_000 });
    expect(await gatewayRequestExists(request, 'EN-BETWEEN-FENCES'), 'the essay text').toBe(true);
    expect(await gatewayRequestExists(request, `writings/${SLUG}`), 'an address corpus_read opens').toBe(true);
    // Told only the corpus path, it gave the visitor a page address under /output (prod 2026-12-25).
    expect(await gatewayRequestExists(request, `page /writings/${SLUG}`), 'the page it is on').toBe(true);
    expect(await gatewayRequestExists(request, 'ZH-BETWEEN-FENCES'), 'one language, not both').toBe(false);
  });

  test('a Chinese page sends the Chinese text', async () => {
    const sess = await issueSession(request, { handle: OWNER.handle, mode: 'public', visitor_name: 'Z' });
    await turnOnEssay(request, sess, 'zh');
    expect(await gatewayRequestExists(request, 'ZH-BETWEEN-FENCES')).toBe(true);
    expect(await gatewayRequestExists(request, 'EN-BETWEEN-FENCES')).toBe(false);
  });

  test('a code that may not read essays gets none of its text', async () => {
    const sess = await issueSession(request, { handle: OWNER.handle, code: WIKI_ONLY, visitor_name: 'K' });
    await turnOnEssay(request, sess, 'en');
    expect(await gatewayRequestExists(request, 'BETWEEN-FENCES')).toBe(false);
  });

  test('corpus_read returns the prose between code fences, in the language asked for', async () => {
    const sess = await issueSession(request, { handle: OWNER.handle, mode: 'public', visitor_name: 'R' });
    expect(await read(request, sess, { path: `writings/${SLUG}` })).toContain('EN-BETWEEN-FENCES');
    expect(await read(request, sess, { path: `writings/${SLUG}`, lang: 'zh' })).toContain('ZH-BETWEEN-FENCES');
  });
});

async function turnOnEssay(request: APIRequestContext, sess: VisitorSession, lang: string): Promise<void> {
  const tag = await scriptMockReplyText(request, 'ok');
  const res = await request.post(`${BACKEND}/api/v1/agent/turn`, {
    headers: { Authorization: `Bearer ${sess.session_token}` },
    data: {
      user_message: `what does it say?${tag}`, conversation_id: sess.conversation_id, page_lang: lang,
      doc_context: { genre: 'writing', path: SLUG, title: 'Two Conditions' },
    },
  });
  await res.text();
  expect(res.status(), 'the turn runs').toBe(200);
}

async function read(
  request: APIRequestContext, s: VisitorSession, data: { path: string; lang?: string },
): Promise<string> {
  const res = await request.post(`${BACKEND}/api/v1/sessions/${s.conversation_id}/tools/corpus_read`,
    { headers: { Authorization: `Bearer ${s.session_token}` }, data });
  return ((await res.json()) as { result?: { body?: string } }).result?.body ?? '';
}
