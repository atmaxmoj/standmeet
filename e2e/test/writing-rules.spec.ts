// writing-rules.spec.ts —— the instance checks each write against the owner's rules.
//
// Design: docs/design/writing-guides-and-rules.md; tests 4, 5, 8–13, 18a, 18b, 20.
//
// A hard rule stores nothing and says what to change. A soft rule stores the text and says what
// to change. rules.check gives the same findings and writes nothing. Quoted text is not read.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import {
  openSession, refusal, ruleLog, setRule, tool, wikiTitles,
  type Finding, type Rule, type RulesReceipt, type Session,
} from '@/fixtures/rules';

const OWNER = {
  email: 'rules@example.com', password: 'correct-horse-battery-staple',
  handle: 'rules', fullName: 'Rules Owner',
};

const CLOSER: Rule = {
  id: 'no-summary-closers', kind: 'forbid', surfaces: ['wiki', 'writing'], level: 'hard',
  message: 'Delete the closing summary sentence.', spec: { phrases: ['综上所述'] },
};
const TITLE: Rule = {
  id: 'title-english-only', kind: 'forbid', surfaces: ['wiki'], scope: 'title', level: 'hard',
  message: 'Write the title in English.', spec: { pattern: '\\p{Han}+' },
};
const FILLER: Rule = {
  id: 'no-filler', kind: 'forbid', surfaces: ['wiki'], level: 'soft',
  message: 'Delete the filler phrase.', spec: { phrases: ['值得注意的是'] },
};

const BAD_BODY = '第一段。\n\n综上所述，这是结论。';

let api: APIRequestContext;
let s: Session;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ playwright }) => {
  api = await playwright.request.newContext();
  s = await openSession(api, OWNER);
});

test.afterAll(async () => { await api.dispose(); });

test.describe('rules · the owner stores them', () => {
  test('a rule set is listed, and the same id set again replaces it', async () => {
    await setRule(s, { ...CLOSER, message: 'first wording' });
    await setRule(s, CLOSER);

    const { items } = await tool<{ items: Rule[] }>(s, 'rules.list', {});
    const mine = items.filter((r) => r.id === CLOSER.id);
    expect(mine, 'one rule, not two').toHaveLength(1);
    expect(mine[0]?.message).toBe(CLOSER.message);
    expect(mine[0]?.level).toBe('hard');
  });

  test('a pattern that does not compile is refused with the reason', async () => {
    const err = await refusal(s, 'rules.set', { ...TITLE, id: 'broken', spec: { pattern: '([a-z' } });

    expect(err, 'the rule is not stored').not.toBe('');
    expect(err, "the compiler's own message").toMatch(/missing closing|error parsing regexp/i);
  });
});

test.describe('rules · a hard rule stores nothing', () => {
  test('the write is refused and names the rule, the line, the text and the fix', async () => {
    const err = await refusal(s, 'corpus.create', { genre: 'wiki', title: 'Closer', body: BAD_BODY });

    expect(err).toContain('nothing was written');
    expect(err).toContain(CLOSER.id);
    expect(err).toContain('line 3');
    expect(err).toContain('综上所述');
    expect(err).toContain(CLOSER.message);
  });

  test('the entry does not exist, and the log has the refusal', async () => {
    expect(await wikiTitles(s)).not.toContain('Closer');

    const rows = await ruleLog(s, CLOSER.id);
    expect(rows[0]?.outcome).toBe('rejected');
    expect(rows[0]?.operation).toBe('corpus.create');
    expect(rows[0]?.surface).toBe('wiki');
    expect(rows[0]?.found).toBe('综上所述');
  });

  test('two broken rules come back in one refusal', async () => {
    await setRule(s, TITLE);

    const err = await refusal(s, 'corpus.create', { genre: 'wiki', title: '结论', body: BAD_BODY });

    expect(err).toContain(CLOSER.id);
    expect(err).toContain(TITLE.id);
    expect(err).toContain('2 hard rules');
  });

  test('the same phrase inside a quote or a code fence is not read', async () => {
    const quoted = '正文。\n\n> 综上所述，这是别人的话。\n\n```\n综上所述\n```\n';

    const made = await tool<{ title: string }>(s, 'corpus.create', { genre: 'wiki', title: 'Quoted', body: quoted });

    expect(made.title).toBe('Quoted');
  });

  test('a rule for wiki does not read a raw note', async () => {
    const made = await tool<{ id: string }>(s, 'corpus.create', { genre: 'raw', body: BAD_BODY, tags: [] });

    expect(made.id).not.toBe('');
  });
});

test.describe('rules · a soft rule stores the text and reports', () => {
  test('the entry is stored and the receipt holds the finding', async () => {
    await setRule(s, FILLER);

    const made = await tool<{ id: string; rules: RulesReceipt }>(s, 'corpus.create', {
      genre: 'wiki', title: 'Filler', body: '值得注意的是，这句话可以删。',
    });

    expect(made.id).not.toBe('');
    expect(made.rules.checked, 'the three wiki rules read it').toBe(3);
    expect(made.rules.soft.map((f) => f.rule)).toEqual([FILLER.id]);
    expect(made.rules.soft[0]?.message).toBe(FILLER.message);

    const rows = await ruleLog(s, FILLER.id);
    expect(rows[0]?.outcome).toBe('stored');
    expect(rows[0]?.entry).toBe(made.id);
  });

  test('a disabled rule is not run', async () => {
    await setRule(s, { ...FILLER, enabled: false });

    const made = await tool<{ rules: RulesReceipt }>(s, 'corpus.create', {
      genre: 'wiki', title: 'Filler Two', body: '值得注意的是，这句话也在。',
    });

    expect(made.rules.soft).toEqual([]);
    expect(made.rules.checked).toBe(2);
  });
});

test.describe('rules.check · the same findings, nothing written', () => {
  test('it reports what the write refused on', async () => {
    const out = await tool<{ acceptable: boolean; findings: Finding[] }>(s, 'rules.check', {
      surface: 'wiki', title: '结论', body: BAD_BODY,
    });

    expect(out.acceptable).toBe(false);
    expect(out.findings.map((f) => f.rule).sort()).toEqual([CLOSER.id, TITLE.id]);
    expect(out.findings.find((f) => f.rule === CLOSER.id)?.line).toBe(3);
  });

  test('and it stored nothing and logged nothing', async () => {
    expect(await wikiTitles(s)).not.toContain('结论');
    expect(await ruleLog(s, TITLE.id), 'one row: the refused write, not the check').toHaveLength(1);
  });
});

// A rule added today does not refuse an entry stored yesterday. The audit is how the owner sees
// which stored entries break the rules as they are now (design section 5.2, test 21).
test.describe('rules.audit · entries stored before a rule', () => {
  test('an entry that breaks a rule added later is listed with its finding', async () => {
    const made = await tool<{ id: string }>(s, 'corpus.create', {
      genre: 'wiki', title: 'Before The Rule', body: 'An old habit: very unique.',
    });
    await setRule(s, {
      id: 'no-very-unique', kind: 'forbid', surfaces: ['wiki'], level: 'hard',
      message: 'Write "unique".', spec: { phrases: ['very unique'] },
    });

    const { items } = await tool<{ items: { id: string; title: string; findings: Finding[] }[] }>(
      s, 'rules.audit', { surface: 'wiki' },
    );

    expect(items.find((e) => e.id === made.id)?.findings[0]?.rule).toBe('no-very-unique');
    expect(items.map((e) => e.title), 'an entry that breaks nothing is not listed').not.toContain('Quoted');
  });
});
