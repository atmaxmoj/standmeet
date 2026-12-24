// writing-guides.spec.ts —— the text an agent reads before it writes comes from the instance.
//
// Design: docs/design/writing-guides-and-rules.md, sections 3.1, 5.1 and 8; tests 1–3.
//
// A hosted client has no local skills and no memory notes. What it knows about how this instance
// stores text is what the instance tells it: the server instructions name skills.list, a bundled
// skill states the format, and the owner's own guide is found by its description.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { callTool, initMCP, serverInstructions } from '@/fixtures/mcp';

const OWNER = {
  email: 'guides@example.com', password: 'correct-horse-battery-staple',
  handle: 'guides', fullName: 'Guides Owner',
};

interface Skill { slug: string; description: string; body?: string; source: string; version: number }

let api: APIRequestContext;
let token = '';
let sid = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ playwright }) => {
  resetInstance();
  api = await playwright.request.newContext();
  await claim(api, findSetupToken(), OWNER);
  const { csrf } = await loginAPI(api, OWNER.email, OWNER.password);
  token = await createAPIToken(api, csrf, 'guides');
  sid = await initMCP(api, token);
});

test.afterAll(async () => { await api.dispose(); });

test.describe('writing guides · an agent learns the rules from the instance', () => {
  test('the server instructions tell an agent to read the skills before it writes', async () => {
    const told = await serverInstructions(api, token);

    expect(told, 'names the tool that lists the guides').toContain('skills.list');
    expect(told, 'says the instance checks a write').toContain('rules.check');
  });

  test('a fresh instance ships the format guide, with the pane shape to copy', async () => {
    const { skills } = await callTool<{ skills: Skill[] }>(api, token, sid, 'skills.list', {});
    const shipped = skills.find((s) => s.slug === 'writing-format');

    expect(shipped, 'the bundled guide is listed').toBeDefined();
    expect(shipped?.source).toBe('bundled');
    expect(shipped?.description ?? '', 'its description says when to read it').toMatch(/before you write/i);

    const guide = await callTool<Skill>(api, token, sid, 'skills.get', { slug: 'writing-format' });
    expect(guide.body ?? '', 'the multilingual shape').toContain('[!lang] zh');
    expect(guide.body ?? '', 'how a link resolves').toMatch(/\[\[.*\]\].*title/is);
  });

  test("the owner's own guide is listed with its description and read back whole", async () => {
    await callTool(api, token, sid, 'skills.create', {
      slug: 'writing-style', name: 'Writing style',
      description: 'Read before you write or edit a wiki entry, an output or a writing.',
      body: '# Writing style\n\nWrite the conclusion first.',
    });

    const { skills } = await callTool<{ skills: Skill[] }>(api, token, sid, 'skills.list', {});
    const mine = skills.find((s) => s.slug === 'writing-style');
    expect(mine?.description).toContain('Read before you write');

    const guide = await callTool<Skill>(api, token, sid, 'skills.get', { slug: 'writing-style' });
    expect(guide.body).toContain('Write the conclusion first.');
  });
});
