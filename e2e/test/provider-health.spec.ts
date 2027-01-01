// provider-health.spec.ts — the owner is told when an inference provider stops working.
//
// Live instance, 2026-12-31: the provider's account ran out of credit. Every visitor turn failed
// with "Something went wrong on my end", and nobody was told: the owner learned of it from a
// visitor's screen.
//
// Two signals, one state per provider (ok / failing):
//   - a real turn that the provider refuses for credit or for the key marks it failing at once;
//   - a daily probe sends each provider that has a key ONE request with a one-token answer.
// The owner gets one mail when a provider starts failing and one when it works again.
//
// The probe spends the owner's money, so its cost is part of the contract and is asserted on the
// requests the gateway received: one per provider per day, answer capped at one token, none when
// the owner switched it off.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { createCode } from '@/fixtures/codes';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import {
  clearMailpit, configureMailSupplier, countMailpitMessages, waitForMailToContaining,
} from '@/fixtures/mail';
import { callTool, initMCP } from '@/fixtures/mcp';
import {
  gatewayRequestsFrom, resetGatewayRequests, setGatewayCredit,
} from '@/fixtures/mock-llm-script';
import { gotoAdminSection } from '@/fixtures/navigate';
import { runPeriodicNow } from '@/fixtures/periodic';
import { createProvider, type ProviderView } from '@/fixtures/providers';
import { createRole } from '@/fixtures/roles';
import { issueSession, sendMessage } from '@/fixtures/visitor';

const OWNER = {
  email: 'provider-health@example.com', password: 'correct-horse-battery-staple',
  handle: 'providerhealth', fullName: 'Provider Health Owner',
};
const GATEWAY = 'http://llm-gateway:9300';
const DRY = { label: 'no-credit-account', key: 'sk-dryac-000000000000', prefix: 'sk-dryac' };
const FINE = { label: 'paid-up-account', key: 'sk-paidu-000000000000', prefix: 'sk-paidu' };
const PROBE = 'provider probe';

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

interface Health { state: string; detail: string; checked_at: string | null }
type ProviderWithHealth = ProviderView & { health: Health };

let api: APIRequestContext;
let csrf = '';
let token = '';
let sid = '';
let dry: ProviderView;
let fine: ProviderView;

const tool = <T>(name: string, args: Record<string, unknown>) => callTool<T>(api, token, sid, name, args);
const health = async (id: string): Promise<Health> => {
  const all = await tool<ProviderWithHealth[]>('providers.list', {});
  const one = all.find((p) => p.id === id);
  if (!one) throw new Error(`provider ${id} not in the book`);
  return one.health;
};
const eventCount = async (type: string): Promise<number> =>
  (await tool<{ events: unknown[] }>('events.list', { type, limit: 200 })).events.length;

async function askOnDryProvider(request: APIRequestContext, code: string, text: string): Promise<string> {
  const sess = await issueSession(request, { handle: OWNER.handle, code, visitor_name: 'V' });
  // The turn ends in an error frame; the fixture throws its message, which is what the visitor reads.
  return sendMessage(request, sess, text).then(
    async (res) => (await res.body()).toString(),
    (err: unknown) => (err instanceof Error ? err.message : String(err)),
  );
}

// An owner with a mail supplier and two providers on the gateway: one whose account has no
// credit (with a role and two codes that run on it), one that is paid up.
async function setUp(): Promise<void> {
  await claim(api, findSetupToken(), OWNER);
  csrf = (await loginAPI(api, OWNER.email, OWNER.password)).csrf;
  token = await createAPIToken(api, csrf, 'provider-health');
  sid = await initMCP(api, token);
  await configureMailSupplier(api, OWNER.email, OWNER.password);
  csrf = (await loginAPI(api, OWNER.email, OWNER.password)).csrf;
  dry = await createProvider(api, csrf, {
    label: DRY.label, provider: 'anthropic', endpoint: GATEWAY, model: 'mock-model-dry', key: DRY.key,
  });
  fine = await createProvider(api, csrf, {
    label: FINE.label, provider: 'deepseek', endpoint: GATEWAY, model: 'mock-model-fine', key: FINE.key,
  });
  const role = await createRole(api, csrf, {
    name: 'on-dry', description: 'runs on the account with no credit', corpus_uris: ['wiki://**'],
    provider_id: dry.id,
  });
  for (const code of ['DRY-ONE', 'DRY-TWO']) {
    await createCode(api, csrf, { code, label: code, assumed_role_id: role.id });
  }
  await setGatewayCredit(api, DRY.prefix, true);
  await setGatewayCredit(api, FINE.prefix, false);
  await clearMailpit(api);
  await resetGatewayRequests(api);
}

test.describe.configure({ mode: 'serial', timeout: 300_000 });

test.beforeAll(async ({ playwright }) => {
  resetInstance();
  api = await playwright.request.newContext();
  await setUp();
});

test.afterAll(async () => {
  await setGatewayCredit(api, DRY.prefix, false);
  await api.dispose();
});

test.describe('providers · a refused turn tells the owner once', () => {
  test('a turn refused for credit: the owner gets one mail, the paid-up provider answers', async ({ request }) => {
    // The owner has a second provider, so the factory fallback rule answers on it
    // (provider-fallback.spec); one provider alone is that spec's last test.
    const first = await askOnDryProvider(request, 'DRY-ONE', 'hello');
    expect(first, 'the visitor gets an answer').not.toMatch(/AI provider|went wrong/i);

    const mail = await waitForMailToContaining(api, OWNER.email, DRY.label, 60_000);
    expect(`${mail.subject}\n${mail.text}`, 'the mail carries the provider\'s own words')
      .toContain('credit balance is too low');
    expect(await health(dry.id)).toMatchObject({ state: 'failing' });
    expect((await health(dry.id)).detail).toContain('credit balance is too low');

    // A second refused turn is the same outage: no second event, no second mail.
    await askOnDryProvider(request, 'DRY-TWO', 'hello again');
    await expect.poll(() => eventCount('provider.failing'), { timeout: 15_000 }).toBe(1);
    expect(await countMailpitMessages(api), 'one outage, one mail').toBe(1);
  });

  test('the owner sees it on the providers page', async ({ adminPage: page }) => {
    await gotoAdminSection(page, 'providers');
    await page.locator('summary').filter({ hasText: 'more AIs' }).click();
    await expect(page.getByTestId(`provider-health-${dry.id}`)).toContainText('credit balance is too low');
  });

});

test.describe('providers · the daily probe and the recovery', () => {
  test('switched off, the daily probe sends nothing', async () => {
    await tool('provider_alerts.set', { enabled: false });
    await resetGatewayRequests(api);
    await runPeriodicNow({ request: api, apiToken: token, sid }, PROBE);
    expect(await gatewayRequestsFrom(api, FINE.prefix), 'off means no request').toHaveLength(0);
    expect(await gatewayRequestsFrom(api, DRY.prefix)).toHaveLength(0);
  });

  test('switched on, each provider gets one one-token request a day and no more', async () => {
    await tool('provider_alerts.set', { enabled: true });
    await resetGatewayRequests(api);
    const run = { request: api, apiToken: token, sid };
    await runPeriodicNow(run, PROBE);

    for (const prefix of [FINE.prefix, DRY.prefix]) {
      const sent = await gatewayRequestsFrom(api, prefix);
      expect(sent, `one request for ${prefix}`).toHaveLength(1);
      expect(sent[0]?.max_tokens, 'the answer is capped at one token').toBe(1);
      expect(sent[0]?.stream, 'one plain request').toBe(false);
    }
    expect(await health(fine.id), 'the paid-up account is recorded as working')
      .toMatchObject({ state: 'ok' });
    expect((await health(fine.id)).checked_at, 'with the time it was checked').not.toBeNull();

    // The job can run again (a restart, an upgrade, a hand on the button): the day's probe is spent.
    await runPeriodicNow(run, PROBE);
    await runPeriodicNow(run, PROBE);
    expect(await gatewayRequestsFrom(api, FINE.prefix), 'still one').toHaveLength(1);
    expect(await gatewayRequestsFrom(api, DRY.prefix), 'still one').toHaveLength(1);

    expect(await eventCount('provider.failing'), 'the probe found the same outage, not a new one').toBe(1);
    expect(await countMailpitMessages(api), 'a working provider and a known outage send no mail').toBe(1);
  });

  test('the account is topped up: the owner checks now and gets one mail that it works again', async () => {
    await setGatewayCredit(api, DRY.prefix, false);
    await resetGatewayRequests(api);
    const after = await tool<{ health: Health }>('providers.probe', { id: dry.id });
    expect(after.health).toMatchObject({ state: 'ok' });
    expect(await gatewayRequestsFrom(api, DRY.prefix), 'checking now is one request').toHaveLength(1);

    // The title of the second mail; the first one's body also says "when it works again".
    const mail = await waitForMailToContaining(api, OWNER.email, `"${DRY.label}" works again`, 60_000);
    expect(mail.subject).toContain(DRY.label);
    expect(await eventCount('provider.recovered')).toBe(1);

    // Checking a provider that already works is not a recovery.
    await tool('providers.probe', { id: dry.id });
    await tool('providers.probe', { id: fine.id });
    expect(await eventCount('provider.recovered')).toBe(1);
    expect(await countMailpitMessages(api), 'one outage: one mail in, one mail out').toBe(2);
  });
});
