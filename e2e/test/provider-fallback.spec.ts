// provider-fallback.spec.ts — when a provider stops answering, the page keeps answering.
//
// Live instance, 2026-12-31: the Anthropic account ran out of credit and every visitor turn
// failed until the owner moved the instance to another provider by hand, and back by hand.
//
// The owner's fallback policy (fallback.get / fallback.set) says what happens instead: an ordered
// list of rules, first match wins, and a default rule that always sits last. The factory default is
// "use the next provider in order that is not failing". A turn that did not run where it was meant
// to is marked on its conversation; the visitor sees no technical notice.
//
// fallback.explain answers "what would happen" with the router's own decision, writing nothing.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claim, clearAIProviderKey, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { clearMailpit, configureMailSupplier, waitForMailToContaining } from '@/fixtures/mail';
import { callTool, initMCP } from '@/fixtures/mcp';
import {
  gatewayRequestsFrom, resetGatewayRequests, setGatewayCredit,
} from '@/fixtures/mock-llm-script';
import { createProvider, type ProviderView } from '@/fixtures/providers';
import { createRole } from '@/fixtures/roles';
import { issueSession, sendMessage, type VisitorSession } from '@/fixtures/visitor';

const OWNER = {
  email: 'provider-fallback@example.com', password: 'correct-horse-battery-staple',
  handle: 'providerfallback', fullName: 'Provider Fallback Owner',
};
const GATEWAY = 'http://llm-gateway:9300';
const PRIMARY = { label: 'first-choice', key: 'sk-prima-000000000000', prefix: 'sk-prima' };
const SECOND = { label: 'second-choice', key: 'sk-secon-000000000000', prefix: 'sk-secon' };
const ROLE = 'on-first';
const PLAIN_ROLE = 'plain';
const HOLD_TEXT = "can't answer questions right now";

let api: APIRequestContext;
let csrf = '';
let token = '';
let sid = '';
let first: ProviderView;
let second: ProviderView;
let codeN = 0;

const tool = <T>(name: string, args: Record<string, unknown>) => callTool<T>(api, token, sid, name, args);
const eventCount = async (type: string): Promise<number> =>
  (await tool<{ events: unknown[] }>('events.list', { type, limit: 200 })).events.length;

interface ConvRow { id: string; degraded: string }
async function degradedOf(convID: string): Promise<string> {
  const out = await tool<{ items: ConvRow[] }>('conversations.list', { limit: 100 });
  const row = out.items.find((c) => c.id === convID);
  if (!row) throw new Error(`conversation ${convID} not listed`);
  return row.degraded;
}

// ask —— a new visitor on a new code of the given role asks one question. Returns what the visitor
// read (the error frame's text when the turn ended in one) and the session.
async function ask(
  request: APIRequestContext, role: string, question: string,
): Promise<{ text: string; sess: VisitorSession }> {
  codeN += 1;
  const code = `FB-${role.toUpperCase()}-${codeN}`;
  await createCode(api, csrf, { code, label: code, assumed_role_id: roleIDs[role] });
  const sess = await issueSession(request, { handle: OWNER.handle, code, visitor_name: 'V' });
  const text = await sendMessage(request, sess, question).then(
    async (res) => (await res.body()).toString(),
    (err: unknown) => (err instanceof Error ? err.message : String(err)),
  );
  return { text, sess };
}
const roleIDs: Record<string, string> = {};

async function setUp(): Promise<void> {
  await claim(api, findSetupToken(), OWNER);
  csrf = (await loginAPI(api, OWNER.email, OWNER.password)).csrf;
  token = await createAPIToken(api, csrf, 'provider-fallback');
  sid = await initMCP(api, token);
  await configureMailSupplier(api, OWNER.email, OWNER.password);
  // claim() seeds a working default provider; without its key it is no candidate, and the book
  // holds exactly the two providers this spec reasons about.
  await clearAIProviderKey(api, OWNER);
  csrf = (await loginAPI(api, OWNER.email, OWNER.password)).csrf;
  first = await createProvider(api, csrf, {
    label: PRIMARY.label, provider: 'anthropic', endpoint: GATEWAY, model: 'mock-model-first', key: PRIMARY.key,
  });
  second = await createProvider(api, csrf, {
    label: SECOND.label, provider: 'deepseek', endpoint: GATEWAY, model: 'mock-model-second', key: SECOND.key,
  });
  for (const name of [ROLE, PLAIN_ROLE]) {
    roleIDs[name] = (await createRole(api, csrf, {
      name, description: 'runs on the first choice', corpus_uris: ['wiki://**'], provider_id: first.id,
    })).id;
  }
  await setGatewayCredit(api, SECOND.prefix, false);
  await clearMailpit(api);
}

test.describe.configure({ mode: 'serial', timeout: 300_000 });

test.beforeAll(async ({ playwright }) => {
  resetInstance();
  api = await playwright.request.newContext();
  await setUp();
});

test.afterAll(async () => {
  await setGatewayCredit(api, PRIMARY.prefix, false);
  await api.dispose();
});

test.describe('fallback · the next provider answers when the first one is down', () => {
  test('a turn refused for credit is answered by the second provider, marked, and the owner told once',
    async ({ request }) => {
      await setGatewayCredit(api, PRIMARY.prefix, true);
      await resetGatewayRequests(api);
      const { text, sess } = await ask(request, ROLE, 'hello');
      expect(text, 'the visitor gets an answer, not an error').not.toMatch(/AI provider|went wrong/i);
      expect(text.trim().length).toBeGreaterThan(0);
      expect((await gatewayRequestsFrom(api, SECOND.prefix)).length, 'the second provider answered')
        .toBeGreaterThan(0);
      expect(await degradedOf(sess.conversation_id), 'the conversation carries the mark').toBe('fallback');
      await expect.poll(() => eventCount('provider.failing'), { timeout: 15_000 }).toBe(1);
      await waitForMailToContaining(api, OWNER.email, `"${PRIMARY.label}" stopped working`, 60_000);
    });

  test('while the first provider is failing, a new turn goes straight to the second', async ({ request }) => {
    await resetGatewayRequests(api);
    const { text, sess } = await ask(request, ROLE, 'hello again');
    expect(text.trim().length).toBeGreaterThan(0);
    expect(await gatewayRequestsFrom(api, PRIMARY.prefix), 'no request to a provider known to be down')
      .toHaveLength(0);
    expect(await degradedOf(sess.conversation_id)).toBe('fallback');
    expect(await eventCount('provider.failing'), 'the same outage').toBe(1);
  });

  test('once the first provider answers a check, the next turn goes back to it', async ({ request }) => {
    await setGatewayCredit(api, PRIMARY.prefix, false);
    await tool('providers.probe', { id: first.id });
    await resetGatewayRequests(api);
    const { sess } = await ask(request, ROLE, 'are you back');
    expect((await gatewayRequestsFrom(api, PRIMARY.prefix)).length, 'back on the first choice')
      .toBeGreaterThan(0);
    expect(await gatewayRequestsFrom(api, SECOND.prefix)).toHaveLength(0);
    expect(await degradedOf(sess.conversation_id), 'a normal turn is not marked').toBe('');
    await expect.poll(() => eventCount('provider.recovered'), { timeout: 15_000 }).toBe(1);
  });
});

test.describe('fallback · a rule the owner writes', () => {
  test('a hold rule: the visitor is told plainly and can leave the question; no model is called',
    async ({ request }) => {
      await tool('fallback.set', { rules: [{ when: 'down', roles: [ROLE], do: 'hold' }] });
      await setGatewayCredit(api, PRIMARY.prefix, true);
      await tool('providers.probe', { id: first.id });
      await resetGatewayRequests(api);

      const { text, sess } = await ask(request, ROLE, 'what do you charge?');
      expect(text, 'the hold sentence, in plain words').toContain(HOLD_TEXT);
      expect(text).not.toMatch(/anthropic|deepseek|first-choice|second-choice|provider/i);
      expect(await gatewayRequestsFrom(api, PRIMARY.prefix), 'no model call').toHaveLength(0);
      expect(await gatewayRequestsFrom(api, SECOND.prefix), 'no model call').toHaveLength(0);
      expect(await degradedOf(sess.conversation_id)).toBe('held');

      // The visitor leaves a note; the owner is told once per conversation.
      const note = await sendMessage(request, sess, 'my email is v@example.com').then(
        async (res) => (await res.body()).toString(), (e: unknown) => String(e));
      expect(note).toContain(HOLD_TEXT);
      await expect.poll(() => eventCount('conversation.held'), { timeout: 15_000 }).toBe(1);
      await waitForMailToContaining(api, OWNER.email, 'could not answer', 60_000);
    });

  test('the dry run gives the router\'s decision and writes nothing', async () => {
    type Explained = { hold: boolean; provider_id: string; rule: number; degraded: boolean };
    const held = await tool<Explained>('fallback.explain', { provider_id: first.id, role: ROLE, fault: 'down' });
    expect(held).toMatchObject({ hold: true, rule: 0, degraded: true });
    const other = await tool<Explained>('fallback.explain', { provider_id: first.id, role: PLAIN_ROLE, fault: 'down' });
    expect(other, 'outside the rule\'s roles the default rule applies').toMatchObject({
      hold: false, provider_id: second.id, rule: -1, degraded: true,
    });
    const fine = await tool<Explained>('fallback.explain', { provider_id: first.id, role: PLAIN_ROLE, fault: 'none' });
    expect(fine).toMatchObject({ hold: false, provider_id: first.id, degraded: false });
    expect(await eventCount('conversation.held'), 'explain writes nothing').toBe(1);
  });

  test('with one provider left there is nowhere to go: the turn fails as before', async ({ request }) => {
    await tool('providers.delete', { id: second.id });
    const { text } = await ask(request, PLAIN_ROLE, 'anyone there');
    expect(text, 'the provider message, not a silent hold').toContain('The AI provider');
  });
});
