// writing-rules-kinds.spec.ts —— what each kind of rule reads, and each entry that is checked.
//
// Design: docs/design/writing-guides-and-rules.md; tests 14–19.
//
// A count rule states how it counts. A rule with a language reads that language's pane only. A
// link must resolve by title. A promotion is checked as the entry it creates. A writing is
// checked like a corpus entry. A vault import is stored and reported, never refused.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import {
  openSession, refusal, setRule, tool,
  type Finding, type Rule, type RulesReceipt, type Session,
} from '@/fixtures/rules';

const OWNER = {
  email: 'rulekinds@example.com', password: 'correct-horse-battery-staple',
  handle: 'rulekinds', fullName: 'Rule Kinds Owner',
};

const SENTENCE: Rule = {
  id: 'sentence-length', kind: 'limit', surfaces: ['output'], level: 'hard',
  message: 'Split the sentence.', spec: { unit: 'han', per: 'sentence', max: 60 },
};
const ZH_ONLY: Rule = {
  id: 'zh-filler', kind: 'forbid', surfaces: ['wiki'], lang: 'zh', level: 'hard',
  message: 'Delete the filler phrase.', spec: { phrases: ['in conclusion', '总而言之'] },
};
const LINKS: Rule = {
  id: 'links-resolve', kind: 'builtin', surfaces: ['wiki'], level: 'hard',
  message: 'Write the link as the title of the entry.', spec: { check: 'links_resolve' },
};
const WRITING: Rule = {
  id: 'writing-title', kind: 'forbid', surfaces: ['writing'], scope: 'title', level: 'hard',
  message: 'Write the title in English.', spec: { pattern: '\\p{Han}+' },
};

const han = (n: number): string => '字'.repeat(n);
const panes = (en: string, zh: string): string =>
  `> [!i18n]\n> > [!lang] en\n> > ${en}\n>\n> > [!lang] zh\n> > ${zh}\n`;

let api: APIRequestContext;
let s: Session;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ playwright }) => {
  api = await playwright.request.newContext();
  s = await openSession(api, OWNER);
  for (const rule of [SENTENCE, ZH_ONLY, LINKS, WRITING]) await setRule(s, rule);
});

test.afterAll(async () => { await api.dispose(); });

test.describe('rules · what a rule reads', () => {
  test('a han limit counts Han characters, not punctuation', async () => {
    const check = (body: string): Promise<{ acceptable: boolean; findings: Finding[] }> =>
      tool(s, 'rules.check', { surface: 'output', title: 'Count', body });

    const long = await check(`${han(74)}。`);
    expect(long.acceptable).toBe(false);
    expect(long.findings[0]?.measured).toBe(74);

    const dense = await check(`${han(60)}${'，'.repeat(30)}。`);
    expect(dense.acceptable, '60 Han and 30 commas is inside the limit').toBe(true);
  });

  test('a rule with a language reads that pane and not the other', async () => {
    const inEnglishPane = await tool<{ acceptable: boolean }>(s, 'rules.check', {
      surface: 'wiki', title: 'Panes', body: panes('And in conclusion, done.', '正文。'),
    });
    expect(inEnglishPane.acceptable, 'the en pane is not a zh text').toBe(true);

    const inChinesePane = await tool<{ acceptable: boolean; findings: Finding[] }>(s, 'rules.check', {
      surface: 'wiki', title: 'Panes', body: panes('Body.', '总而言之，结束。'),
    });
    expect(inChinesePane.acceptable).toBe(false);
    expect(inChinesePane.findings[0]?.found).toBe('总而言之');
  });

  test('a link must resolve to the title of an entry', async () => {
    await tool(s, 'corpus.create', { genre: 'wiki', title: 'Good Regulator', body: 'A note.' });

    const err = await refusal(s, 'corpus.create', {
      genre: 'wiki', title: 'Linker', body: 'See [[Good Regulator]] and [[good-regulator-slug]].',
    });

    expect(err).toContain(LINKS.id);
    expect(err).toContain('good-regulator-slug');
    expect(err, 'the link that resolves is not reported').not.toContain('found "Good Regulator"');
  });
});

// A citation style is a hard check on the mechanism a text cites by: Chicago notes cites in
// footnotes, APA cites "(Author, Year)" with a References list, MLA cites "(Author page)" with a
// Works Cited list (design section 4.2).
test.describe('rules · a citation style is a hard check', () => {
  const style = (id: string, surface: string, name: string): Rule => ({
    id, kind: 'builtin', surfaces: [surface], level: 'hard',
    message: `Cite in ${name} style.`, spec: { check: 'citations', style: name },
  });
  const verdict = async (surface: string, body: string): Promise<{ acceptable: boolean; findings: Finding[] }> =>
    tool(s, 'rules.check', { surface, title: 'Cited', body });

  test('Chicago notes: a parenthetical citation is refused, a footnote is stored', async () => {
    await setRule(s, style('cite-chicago', 'writing', 'chicago-notes'));

    const err = await refusal(s, 'writing_create', {
      slug: 'cited-in-parens', title: 'Cited In Parens', excerpt: 'x', tags: [],
      body_md: 'A claim (Doe, 2019).',
    });
    expect(err).toContain('cite-chicago');
    expect(err).toContain('(Doe, 2019)');

    const made = await tool<{ writing_id: string }>(s, 'writing_create', {
      slug: 'cited-in-notes', title: 'Cited In Notes', excerpt: 'x', tags: [],
      body_md: 'A claim.[^1]\n\n[^1]: Jane Doe, *A Book* (Oxford, 2019), 12.\n',
    });
    expect(made.writing_id).not.toBe('');
  });

  test('Chicago notes: a mark with no note is refused', async () => {
    const out = await verdict('writing', 'A claim.[^1] Another.[^2]\n\n[^1]: Jane Doe, *A Book*, 12.\n');

    expect(out.acceptable).toBe(false);
    expect(out.findings.map((f) => f.found)).toEqual(['[^2] has no note']);
  });

  test('APA: the comma and the References list are required', async () => {
    await setRule(s, style('cite-apa', 'subjectivity', 'apa'));

    expect((await verdict('subjectivity', 'A claim (Doe 2019).\n\n## References\n')).acceptable).toBe(false);
    expect((await verdict('subjectivity', 'A claim (Doe, 2019).')).findings[0]?.found).toBe('no "References" heading');
    expect((await verdict('subjectivity', 'A claim (Doe, 2019).\n\n## References\n')).acceptable).toBe(true);
  });

  test('MLA: author and page, with a Works Cited list', async () => {
    await setRule(s, style('cite-mla', 'raw', 'mla'));

    expect((await verdict('raw', 'A claim (Doe, 2019).')).acceptable).toBe(false);
    expect((await verdict('raw', 'A claim (Doe 12).')).findings[0]?.found).toBe('no "Works Cited" heading');
    expect((await verdict('raw', 'A claim (Doe 12).\n\n## Works Cited\n')).acceptable).toBe(true);
  });
});

test.describe('rules · each entry that is checked', () => {
  test('a promotion is checked as the wiki entry it creates', async () => {
    const raw = await tool<{ id: string }>(s, 'corpus.create', {
      genre: 'raw', body: 'A thought that links to [[nothing-by-this-name]].', tags: [],
    });

    const err = await refusal(s, 'corpus.promote', { genre: 'raw', id: raw.id, title: 'Promoted' });

    expect(err).toContain(LINKS.id);
    expect(err).toContain('nothing-by-this-name');
  });

  test('a writing is refused on a hard rule and on a broken pane structure', async () => {
    const byRule = await refusal(s, 'writing_create', {
      slug: 'han-title', title: '中文标题', excerpt: 'x', body_md: 'Body.', tags: [],
    });
    expect(byRule).toContain(WRITING.id);

    const byPanes = await refusal(s, 'writing_create', {
      slug: 'broken-panes', title: 'Broken Panes', excerpt: 'x', tags: [],
      body_md: '> [!i18n]\n> > [!lang] en\n> > English body.\n>\n> > [!lang] zh\n',
    });
    expect(byPanes).toMatch(/pane is empty/i);
  });

  test('a vault import is stored, and the report holds the finding', async () => {
    const report = await tool<{ created: number; rule_findings: (Finding & { path: string })[] }>(
      s, 'obsidian.import', { files: [{ path: 'wiki/imported.md', content: '# Imported\n\n总而言之，导入的。\n' }] },
    );

    expect(report.created, 'the file is stored').toBeGreaterThanOrEqual(1);
    expect(report.rule_findings.map((f) => f.rule)).toContain(ZH_ONLY.id);
    expect(report.rule_findings[0]?.path).toBe('wiki/imported.md');
  });

  test('an accepted write says how many rules read it', async () => {
    const made = await tool<{ rules: RulesReceipt }>(s, 'corpus.create', {
      genre: 'wiki', title: 'Clean', body: 'A clean note.',
    });

    expect(made.rules.checked).toBe(2);
    expect(made.rules.soft).toEqual([]);
  });
});
