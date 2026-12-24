// text-patch.spec.ts —— a client changes one part of a long text and sends only that part.
//
// A hosted model cannot put a whole long essay in one tool call (its own limit on one argument is
// about 64 KB). So it reads an outline, reads one section, and sends a patch; the instance merges
// the patch into the stored text. The owner, 2026-12-24: the version is "一个短哈希 … 像是git的一样".
//
// What must hold: a patch names its language and the instance handles the pane prefixes; a stale
// version is refused; several operations in one call all apply or none does; a match that is not
// exactly one is refused with the count; the receipt is small; the writing rules still gate it.

import { test, expect } from '@/fixtures/test';
import type { APIRequestContext } from '@playwright/test';

import { openSession, refusal, setRule, tool, type RulesReceipt, type Session } from '@/fixtures/rules';

const OWNER = {
  email: 'textpatch@example.com', password: 'correct-horse-battery-staple',
  handle: 'textpatch', fullName: 'Text Patch Owner',
};

const pane = (lines: string[]): string => lines.map((l) => (l === '' ? '>' : `> > ${l}`)).join('\n');
const EN = ['# Gates', '', 'A gate reads each write.', '', '## How', '', 'It runs before the write.', '',
  '```mermaid', 'graph TD', '## not a heading', '```', '', '## Why', '', 'A late check is a report.'];
const ZH = ['# 门禁', '', '门禁读每一次写入。', '', '## 怎么做', '', '它在写入之前运行。', '', '## 为什么', '', '事后的检查只是报告。'];
const BODY = `> [!i18n]\n> > [!lang] en\n${pane(EN)}\n>\n> > [!lang] zh\n${pane(ZH)}\n`;

interface Section { heading: string; level: number; bytes: number }
interface Outline { version: string; bytes: number; langs: { lang: string; sections: Section[] }[] }
interface Receipt { version: string; bytes: number; changed: { op: string; lang: string; heading: string }[]; rules: RulesReceipt; body?: string }
interface Entry { id: string; body: string; version: string; tags: string[]; show_as_source: boolean }

let api: APIRequestContext;
let s: Session;
let id = '';

const entry = (): Promise<Entry> => tool<Entry>(s, 'corpus.get', { genre: 'wiki', id });
const patch = async (ops: unknown[], extra: Record<string, unknown> = {}): Promise<Receipt> =>
  tool<Receipt>(s, 'corpus.patch', { genre: 'wiki', id, base_version: (await entry()).version, ops, ...extra });

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ playwright }) => {
  api = await playwright.request.newContext();
  s = await openSession(api, OWNER);
  ({ id } = await tool<{ id: string }>(s, 'corpus.create', { genre: 'wiki', title: 'Gates', body: BODY, tags: ['gate'] }));
  await tool(s, 'corpus.update', { genre: 'wiki', id, title: 'Gates', body: BODY, show_as_source: false });
});

test.afterAll(async () => { await api.dispose(); });

test.describe('reading a long text in parts', () => {
  test('an entry carries a short version that changes with its text', async () => {
    const before = await entry();
    expect(before.version).toMatch(/^[0-9a-f]{12}$/);

    await tool(s, 'corpus.update', { genre: 'wiki', id, title: 'Gates', body: `${BODY}\n`, show_as_source: false });
    expect((await entry()).version).not.toBe(before.version);
  });

  test('the outline lists each language and its sections, and holds no body', async () => {
    const out = await tool<Outline & { body?: string }>(s, 'corpus.outline', { genre: 'wiki', id });

    expect(out.body).toBeUndefined();
    expect(out.langs.map((l) => l.lang)).toEqual(['en', 'zh']);
    const en = out.langs[0]?.sections.map((x) => `${x.level} ${x.heading}`);
    expect(en, 'a heading inside a code fence is not a section').toEqual(['1 Gates', '2 How', '2 Why']);
    expect(out.langs[1]?.sections.map((x) => x.heading)).toEqual(['门禁', '怎么做', '为什么']);
    expect(out.version).toBe((await entry()).version);
  });

  test('one section is read without the pane prefixes', async () => {
    const got = await tool<{ body: string }>(s, 'corpus.get_section', { genre: 'wiki', id, lang: 'zh', heading: '怎么做' });

    expect(got.body).toBe('## 怎么做\n\n它在写入之前运行。');
  });
});

test.describe('changing one part', () => {
  test('a text replacement lands in its language pane and the receipt is small', async () => {
    const receipt = await patch([{ op: 'replace_text', lang: 'zh', old: '它在写入之前运行。', new: '它在写入数据库之前运行。' }]);

    expect(receipt.body, 'the receipt does not send the text back').toBeUndefined();
    expect(receipt.changed).toEqual([{ op: 'replace_text', lang: 'zh', heading: '怎么做' }]);
    const now = await entry();
    expect(receipt.version).toBe(now.version);
    expect(now.body).toContain('> > 它在写入数据库之前运行。');
    expect(now.body, 'the other language is untouched').toContain('> > It runs before the write.');
  });

  test('what the patch does not name is kept', async () => {
    const now = await entry();

    expect(now.tags).toEqual(['gate']);
    expect(now.show_as_source).toBe(false);
  });

  test('a stale version is refused and names the current one', async () => {
    const current = (await entry()).version;

    const err = await refusal(s, 'corpus.patch', {
      genre: 'wiki', id, base_version: '000000000000',
      ops: [{ op: 'replace_text', lang: 'en', old: 'A gate reads each write.', new: 'x' }],
    });

    expect(err).toContain(current);
    expect((await entry()).version).toBe(current);
  });

  test('a match that is not exactly one is refused with the count, and nothing is applied', async () => {
    const before = await entry();
    const good = { op: 'replace_text', lang: 'en', old: 'A gate reads each write.', new: 'A gate reads every write.' };

    const none = await refusal(s, 'corpus.patch', {
      genre: 'wiki', id, base_version: before.version, ops: [good, { op: 'replace_text', lang: 'en', old: 'not in the text', new: 'x' }],
    });
    expect(none).toMatch(/found 0 times/);

    const many = await refusal(s, 'corpus.patch', {
      genre: 'wiki', id, base_version: before.version, ops: [{ op: 'replace_text', lang: 'en', old: 'write', new: 'x' }],
    });
    expect(many).toMatch(/found \d+ times/);
    expect((await entry()).body, 'the first operation of the refused call was not applied').toBe(before.body);
  });

  test('sections are replaced, inserted and deleted by heading', async () => {
    await patch([
      { op: 'replace_section', lang: 'en', heading: 'Why', body: '## Why\n\nA check after the write is a report, not a gate.' },
      { op: 'insert_section', lang: 'en', after: 'How', body: '## Where\n\nInside the operation.' },
      { op: 'delete_section', lang: 'zh', heading: '为什么' },
      { op: 'insert_section', lang: 'zh', body: '## 在哪里\n\n在操作里面。' },
    ]);

    const out = await tool<Outline>(s, 'corpus.outline', { genre: 'wiki', id });
    expect(out.langs[0]?.sections.map((x) => x.heading)).toEqual(['Gates', 'How', 'Where', 'Why']);
    expect(out.langs[1]?.sections.map((x) => x.heading), 'no heading names a place: the end of the zh pane')
      .toEqual(['门禁', '怎么做', '在哪里']);
    expect((await entry()).body).toContain('> > A check after the write is a report, not a gate.');
  });

  test('a dry run reports and writes nothing', async () => {
    const before = await entry();

    const receipt = await patch([{ op: 'delete_section', lang: 'en', heading: 'Where' }], { dry_run: true });

    expect(receipt.changed).toEqual([{ op: 'delete_section', lang: 'en', heading: 'Where' }]);
    expect((await entry()).version).toBe(before.version);
  });

  test("a patch that breaks a hard rule is refused by the rule", async () => {
    await setRule(s, {
      id: 'no-closers', kind: 'forbid', surfaces: ['wiki'], level: 'hard',
      message: 'Delete the closing sentence.', spec: { phrases: ['in conclusion'] },
    });
    const before = await entry();

    const err = await refusal(s, 'corpus.patch', {
      genre: 'wiki', id, base_version: before.version,
      ops: [{ op: 'insert_section', lang: 'en', body: '## End\n\nSo, in conclusion, it works.' }],
    });

    expect(err).toContain('no-closers');
    expect((await entry()).version).toBe(before.version);
  });
});

test.describe('a long writing built section by section', () => {
  test('no call carries more than one section, and the whole is stored', async () => {
    const made = await tool<{ writing_id: string; version: string }>(s, 'writing_create', {
      slug: 'built-in-parts', title: 'Built In Parts', excerpt: 'Long.', body_md: '# Built In Parts\n\nThe start.',
      tags: ['long'], publish: true,
    });
    const section = (n: number): string => `## Part ${n}\n\n${'A sentence of part that goes on. '.repeat(900)}`;
    let version = made.version;
    for (let n = 1; n <= 8; n += 1) {
      const body = section(n);
      expect(body.length, 'one section fits one call').toBeLessThan(60_000);
      ({ version } = await tool<Receipt>(s, 'writings.patch', {
        writing_id: made.writing_id, base_version: version, ops: [{ op: 'insert_section', body }],
      }));
    }

    const out = await tool<Outline>(s, 'writings.outline', { writing_id: made.writing_id });
    expect(out.bytes, 'far over what one call can carry').toBeGreaterThan(200_000);
    expect(out.langs[0]?.sections.map((x) => x.heading)).toEqual(
      ['Built In Parts', ...Array.from({ length: 8 }, (_, i) => `Part ${i + 1}`)],
    );
    const { items } = await tool<{ items: { slug: string; tags: string[]; published: boolean; excerpt: string }[] }>(s, 'writings.list', {});
    const kept = items.find((w) => w.slug === 'built-in-parts');
    expect({ tags: kept?.tags, published: kept?.published, excerpt: kept?.excerpt }, 'a patch keeps what it does not name')
      .toEqual({ tags: ['long'], published: true, excerpt: 'Long.' });
  });
});
