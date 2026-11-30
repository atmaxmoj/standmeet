// source-register —— the add-a-board form's field logic: which settings a board takes, which one is
// still empty, and what a backend 400 means in plain words. The backend stays the one validator;
// this only names the empty field before a request the backend would reject anyway.

import { APIError } from '@/lib/api/api-error';
import { ADAPTER_KINDS } from '@/lib/admin/use-admin-sources';
import { ShownError } from '@/lib/ui/error-text';

// exampleOf —— the board's settings with an example value each, read off ADAPTER_KINDS. A board
// that needs no settings → {}.
export function exampleOf(kind: string): Record<string, string> {
  return parseConfig(ADAPTER_KINDS.find((a) => a.kind === kind)?.config ?? '');
}

export function parseConfig(text: string): Record<string, string> {
  try { return asObject(JSON.parse(text)); } catch { return {}; }
}

function asObject(v: unknown): Record<string, string> {
  return v !== null && typeof v === 'object'
    ? Object.fromEntries(Object.entries(v).map(([k, val]) => [k, String(val)]))
    : {};
}

// blankConfig —— a board's settings with every value empty: the fields start empty and show the
// example as a placeholder (prefilling "airbnb" would register Airbnb by accident).
export function blankConfig(kind: string): string {
  const keys = Object.keys(exampleOf(kind));
  return keys.length === 0 ? '' : JSON.stringify(Object.fromEntries(keys.map((k) => [k, ''])));
}

// OPTIONAL_KINDS —— boards whose settings are all optional filters (jba: ats, location). Every
// other board needs each setting it shows.
const OPTIONAL_KINDS = new Set(['jba']);

export const settingsRequired = (kind: string): boolean => !OPTIONAL_KINDS.has(kind);

// firstMissing —— the first empty field the backend would reject, or null. 'label' is the name.
export function firstMissing(kind: string, label: string, config: string): string | null {
  const required = settingsRequired(kind) ? Object.keys(exampleOf(kind)) : [];
  const values: Record<string, string> = { ...parseConfig(config), label };
  return ['label', ...required].find((k) => isBlank(values[k])) ?? null;
}

const isBlank = (v: string | undefined): boolean => (v ?? '').trim() === '';

// invalidProps —— aria-invalid + aria-describedby for a field, set only while it is the empty one.
export const errId = (key: string): string => `source-err-${key}`;
export function invalidProps(missing: string | null, key: string) {
  const on = missing === key;
  return { 'aria-invalid': on, 'aria-describedby': on ? errId(key) : undefined };
}

// plain400 —— a backend 400 ("greenhouse missing company: job source config invalid") becomes one
// plain sentence, and the field it names is marked. Any other error passes through unchanged.
export function plain400(e: unknown, setMissing: (k: string | null) => void, sentence: string): unknown {
  if (!is400(e)) return e;
  setMissing(namedField(e.message));
  return new ShownError(sentence);
}

const is400 = (e: unknown): e is APIError => e instanceof APIError && e.status === 400;

function namedField(message: string): string | null {
  return /missing (\w+)/.exec(message)?.[1] ?? null;
}
