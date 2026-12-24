import { describe, expect, it } from 'vitest';

import { EMPTY_DRAFT, draftOf, ruleOf } from '@/lib/admin/writing-rule-draft';

describe('a rule draft sends the parameters of its kind and no others', () => {
  it('forbid: one phrase per line, blank lines dropped, no limit fields', () => {
    const rule = ruleOf({ ...EMPTY_DRAFT, id: ' no-closers ', message: 'Delete it.', phrases: 'a\n\n b \n', max: '9' });
    expect(rule.id).toBe('no-closers');
    expect(rule.spec).toEqual({ phrases: ['a', 'b'] });
    expect(rule).not.toHaveProperty('lang');
  });

  it('limit: the typed bounds become numbers; an empty box sends nothing', () => {
    const rule = ruleOf({ ...EMPTY_DRAFT, kind: 'limit', unit: 'han', per: 'sentence', max: '60', min: '' });
    expect(rule.spec).toEqual({ unit: 'han', per: 'sentence', max: 60 });
  });

  it('builtin: the style goes only with the citations check', () => {
    expect(ruleOf({ ...EMPTY_DRAFT, kind: 'builtin', check: 'links_resolve' }).spec).toEqual({ check: 'links_resolve' });
    expect(ruleOf({ ...EMPTY_DRAFT, kind: 'builtin', check: 'citations', style: 'apa' }).spec)
      .toEqual({ check: 'citations', style: 'apa' });
  });

  it('a stored rule opens in the form and sends back the same rule', () => {
    const stored = {
      id: 'zh-filler', kind: 'forbid', surfaces: ['wiki', 'writing'], scope: 'body', lang: 'zh',
      level: 'soft', message: 'Delete the filler.', enabled: false, spec: { phrases: ['x', 'y'], pattern: 'z+' },
    };
    expect(ruleOf(draftOf(stored))).toEqual(stored);
  });
});
