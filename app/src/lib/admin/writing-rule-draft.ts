// writing-rule-draft —— the rule form's state, and the rule it sends. A form holds text (a phrase
// per line, a number as typed); a rule holds a spec with only the parameters of its kind.

import type { Rule, RuleSpec } from '@/lib/admin/use-writing-rules';

export const KINDS = ['forbid', 'require', 'limit', 'builtin'] as const;
export const SURFACES = ['wiki', 'output', 'writing', 'subjectivity', 'raw'] as const;
// The surfaces the audit reads: a writing is checked when it is saved, not listed here.
export const AUDIT_SURFACES = ['wiki', 'output', 'subjectivity', 'raw'] as const;
export const SCOPES = ['body', 'title', 'excerpt'] as const;
export const LEVELS = ['hard', 'soft'] as const;
export const UNITS = [
  'chars', 'han', 'words', 'lines', 'headings', 'images', 'links', 'code_blocks', 'diagrams',
] as const;
export const PERS = ['document', 'paragraph', 'sentence'] as const;
export const CHECKS = ['links_resolve', 'heading_order', 'footnotes_paired', 'citations'] as const;
export const STYLES = ['chicago-notes', 'apa', 'mla'] as const;

export interface RuleDraft {
  id: string;
  kind: string;
  surfaces: readonly string[];
  scope: string;
  lang: string;
  level: string;
  message: string;
  enabled: boolean;
  phrases: string;
  pattern: string;
  unit: string;
  per: string;
  min: string;
  max: string;
  check: string;
  style: string;
}

export const EMPTY_DRAFT: RuleDraft = {
  id: '', kind: 'forbid', surfaces: ['wiki'], scope: 'body', lang: '', level: 'hard', message: '',
  enabled: true, phrases: '', pattern: '', unit: 'han', per: 'sentence', min: '', max: '',
  check: 'links_resolve', style: 'chicago-notes',
};

const text = (n: number | undefined): string => (n === undefined ? '' : String(n));

// draftOf —— a stored rule as the form shows it.
export function draftOf(rule: Rule): RuleDraft {
  const s = rule.spec;
  return {
    ...EMPTY_DRAFT,
    id: rule.id, kind: rule.kind, surfaces: rule.surfaces, scope: rule.scope, lang: rule.lang ?? '',
    level: rule.level, message: rule.message, enabled: rule.enabled,
    phrases: (s.phrases ?? []).join('\n'), pattern: s.pattern ?? '',
    unit: s.unit ?? EMPTY_DRAFT.unit, per: s.per ?? EMPTY_DRAFT.per, min: text(s.min), max: text(s.max),
    check: s.check ?? EMPTY_DRAFT.check, style: s.style ?? EMPTY_DRAFT.style,
  };
}

const lines = (s: string): string[] => s.split('\n').map((l) => l.trim()).filter((l) => l !== '');

// bound —— a typed number as a spec field, or nothing when the box is empty or not a number.
function bound(key: 'min' | 'max', typed: string): RuleSpec {
  const n = Number(typed);
  return typed.trim() === '' || Number.isNaN(n) ? {} : { [key]: n };
}

function matcher(d: RuleDraft): RuleSpec {
  const phrases = lines(d.phrases);
  return {
    ...(phrases.length > 0 ? { phrases } : {}),
    ...(d.pattern.trim() === '' ? {} : { pattern: d.pattern.trim() }),
  };
}

const SPEC_OF: Record<string, (d: RuleDraft) => RuleSpec> = {
  forbid: matcher,
  require: (d) => ({ ...matcher(d), ...bound('min', d.min) }),
  limit: (d) => ({ unit: d.unit, per: d.per, ...bound('min', d.min), ...bound('max', d.max) }),
  builtin: (d) => ({ check: d.check, ...(d.check === 'citations' ? { style: d.style } : {}) }),
};

// ruleOf —— the rule a draft sends: the parameters of its kind and no others.
export function ruleOf(d: RuleDraft): Rule {
  return {
    id: d.id.trim(), kind: d.kind, surfaces: [...d.surfaces], scope: d.scope, level: d.level,
    message: d.message.trim(), enabled: d.enabled, spec: (SPEC_OF[d.kind] ?? matcher)(d),
    ...(d.lang.trim() === '' ? {} : { lang: d.lang.trim() }),
  };
}
