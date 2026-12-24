// use-writing-rules —— the owner's writing rules (docs/design/writing-guides-and-rules.md): what
// the instance checks on each write to the corpus. The rules page lists and edits them, tries a
// text against them, and reads what the gate did. Decisions live in the backend; this file reads
// and sends.

import { z } from 'zod';

import { adminAPI } from '@/lib/api/admin';
import { APIError } from '@/lib/api/api-error';
import { createResourceStore, useResource } from '@/lib/state/create-resource-store';
import type { ResourceStatus } from '@/lib/state/status';
import { ShownError } from '@/lib/ui/error-text';

const SpecSchema = z.object({
  phrases: z.array(z.string()).optional(),
  pattern: z.string().optional(),
  unit: z.string().optional(),
  per: z.string().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  check: z.string().optional(),
  style: z.string().optional(),
});
export type RuleSpec = z.infer<typeof SpecSchema>;

const RuleSchema = z.object({
  id: z.string(),
  kind: z.string(),
  surfaces: z.array(z.string()),
  scope: z.string(),
  lang: z.string().optional(),
  level: z.string(),
  message: z.string(),
  spec: SpecSchema,
  enabled: z.boolean(),
  // The last 30 days of the gate under this rule; absent on the answer to a save.
  rejected_30d: z.number().optional(),
  stored_30d: z.number().optional(),
});
export type Rule = z.infer<typeof RuleSchema>;

const FindingSchema = z.object({
  rule: z.string(),
  level: z.string(),
  scope: z.string(),
  line: z.number(),
  found: z.string(),
  message: z.string(),
  measured: z.number().optional(),
});
export type Finding = z.infer<typeof FindingSchema>;

const CheckSchema = z.object({ acceptable: z.boolean(), findings: z.array(FindingSchema) });
export type CheckResult = z.infer<typeof CheckSchema>;

const LogRowSchema = z.object({
  at: z.string(),
  operation: z.string(),
  client: z.string(),
  outcome: z.string(),
  found: z.string(),
  line: z.number(),
});
export type LogRow = z.infer<typeof LogRowSchema>;

const AuditEntrySchema = z.object({
  id: z.string(),
  title: z.string(),
  findings: z.array(FindingSchema),
});
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

// One page holds every rule (the backend caps the set at one page).
const rulesStore = createResourceStore<Rule[]>({
  name: 'writing-rules',
  fetcher: () => adminAPI.get('/rules', z.object({ items: z.array(RuleSchema) })).then((p) => p.items),
});

export interface WritingRulesHook {
  status: ResourceStatus;
  rules: readonly Rule[];
  error: string | null;
}

export function useWritingRules(): WritingRulesHook {
  const res = useResource(rulesStore);
  return { status: res.status, rules: res.data ?? [], error: res.error };
}

// asShown —— a rule the backend refuses comes back as a 400 whose message names the field and the
// reason (the pattern compiler's own words). That sentence is the one the owner needs, as it is.
function asShown(e: unknown): never {
  throw e instanceof APIError && e.status === 400 ? new ShownError(e.message) : e;
}

// saveRule —— create the rule, or replace the rule with that id; the list is read again for the
// order and the counts.
export async function saveRule(rule: Rule): Promise<void> {
  await adminAPI.post('/rules', rule, RuleSchema).catch(asShown);
  await rulesStore.getState().refreshSilent();
}

export async function removeRule(id: string): Promise<void> {
  await adminAPI.deleteVoid(`/rules/${encodeURIComponent(id)}`);
  rulesStore.getState().mutate((prev) => (prev ?? []).filter((r) => r.id !== id));
}

// reloadRules —— the counts change when a write somewhere else is refused; the page reads them
// again when the owner comes back to it.
export function reloadRules(): Promise<void> {
  return rulesStore.getState().refreshSilent();
}

export interface TryInput { surface: string; title: string; body: string }

export function checkText(input: TryInput): Promise<CheckResult> {
  return adminAPI.post('/rules/check', { ...input, excerpt: '' }, CheckSchema);
}

const LOG_ROWS = 5;

export function fetchRuleLog(rule: string): Promise<LogRow[]> {
  const path = `/rules/log?rule=${encodeURIComponent(rule)}&limit=${LOG_ROWS}`;
  return adminAPI.get(path, z.object({ items: z.array(LogRowSchema) })).then((p) => p.items);
}

export function fetchAudit(surface: string): Promise<AuditEntry[]> {
  const path = `/rules/audit?surface=${encodeURIComponent(surface)}`;
  return adminAPI.get(path, z.object({ items: z.array(AuditEntrySchema) })).then((p) => p.items);
}
