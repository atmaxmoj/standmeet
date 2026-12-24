// writing-rules-authority.spec.ts —— a hosted app is checked by the rules and cannot change them.
//
// Design: docs/design/writing-guides-and-rules.md, section 6 "Authority"; test 6.
//
// A hosted app reads web pages, and text in them can instruct the model. A connector grant holds
// read and write at most; changing a rule needs the authority class.

import { test, expect } from '@/fixtures/test';

import { callToolOutcome, initMCP, listTools } from '@/fixtures/mcp';
import { connect } from '@/fixtures/oauth';
import { claimFreshOwner } from '@/fixtures/seed';

const OWNER = {
  email: 'ruleauth@example.com', password: 'correct-horse-battery-staple',
  handle: 'ruleauth', fullName: 'Rule Authority Owner',
};

const RULE = {
  id: 'planted', kind: 'forbid', surfaces: ['wiki'], level: 'hard',
  message: 'x', spec: { phrases: ['x'] },
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('rules · a hosted app with read and write', () => {
  test.beforeAll(async ({ playwright }) => {
    await claimFreshOwner(playwright, OWNER);
  });

  test('it reads and checks the rules, and has no tool that changes them', async ({ adminPage, request }) => {
    const { tokens } = await connect(adminPage, request, 'read write');
    const sid = await initMCP(request, tokens.access_token);

    const names = (await listTools(request, tokens.access_token, sid)).map((t) => t.name);
    expect(names).toContain('rules.list');
    expect(names).toContain('rules.check');
    expect(names).toContain('rules.log');
    expect(names).not.toContain('rules.set');
    expect(names).not.toContain('rules.delete');

    const forced = await callToolOutcome(request, tokens.access_token, sid, 'rules.set', RULE);
    expect(forced.isError || forced.rpcError !== '', 'a direct call is refused too').toBe(true);

    const listed = await callToolOutcome(request, tokens.access_token, sid, 'rules.list', {});
    expect(listed.isError).toBe(false);
    expect(listed.text, 'the forced rule was not stored').not.toContain('planted');
  });
});
