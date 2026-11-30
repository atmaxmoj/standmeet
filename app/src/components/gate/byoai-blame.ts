// byoai-blame —— which field of the gate's own-key form a press blames: the first one still missing,
// in form order (key, endpoint, model). The SDK ByokPanel firstMissing / reveal pattern.

import { focusOrSay } from '@/lib/ui/announce';

// Need —— the first missing field ('' = the form is ready). A key under 13 characters is missing.
export type Need = 'key' | 'endpoint' | 'model' | '';

// Press —— how many presses found something missing, and what the last one blamed. fault —— set when
// the provider's answer blamed a field that is filled (a blocked endpoint, a refused key): that
// field's value at the press, so the mark stays until the visitor changes it.
// load —— the press was LOAD MODELS with no key (the line says "paste your key first").
export type Press = { n: number; need: Need; fault?: string; load?: boolean };

export function firstMissing(key: string, endpoint: string, model: string): Need {
  const checks: readonly [Need, boolean][] = [
    ['key', key.trim().length > 12], ['endpoint', endpoint.trim() !== ''], ['model', model.trim() !== ''],
  ];
  return checks.find(([, ok]) => !ok)?.[0] ?? '';
}

// FAULT_OF_LIST_CODE —— a model list that failed because of the endpoint or the key, not the
// model (infra/providermodels codes). The press blames that field, as the SDK ByokPanel blames the
// key for models_forbidden.
const FAULT_OF_LIST_CODE: Partial<Record<string, Need>> = {
  endpoint_blocked: 'endpoint', provider_unreachable: 'endpoint', models_forbidden: 'key',
};

// pressOf —— the press record: the first missing field; when that is the model and the provider's
// list just failed for the endpoint's or the key's sake, that field instead (with its value).
export function pressOf(n: number, missing: Need, listCode: string, values: Record<Need, string>): Press {
  const fault = missing === 'model' ? FAULT_OF_LIST_CODE[listCode] : undefined;
  return fault === undefined ? { n, need: missing } : { n, need: fault, fault: values[fault] };
}

// markOf —— the field shown invalid: the one the last press blamed, while it is still the first
// missing one (typing the fix clears it; typing never moves the blame to another field). A field
// the provider blamed stays marked until its value changes.
export function markOf(press: Press, live: Need, values: Record<Need, string>): Need {
  if (press.n === 0) return '';
  if (press.fault !== undefined) return values[press.need] === press.fault ? press.need : '';
  return press.need === live ? live : '';
}

// HINT —— the line beside the submit for each blamed field (gate.byoai keys).
export type HintKey = 'fillHint' | 'modelErrors.endpoint' | 'modelErrors.fill' | 'keyFirst';
const HINT: Record<Need, HintKey> = {
  key: 'fillHint', endpoint: 'modelErrors.endpoint', model: 'modelErrors.fill', '': 'fillHint',
};

// hintOf —— the line for the marked field; a LOAD MODELS press with no key says "key first".
export function hintOf(press: Press, mark: Need): HintKey {
  return press.load === true && mark === 'key' ? 'keyFirst' : HINT[mark];
}

// reveal —— focus a field, opening the "advanced" disclosure that holds it first (a closed
// <details> body cannot take focus). The field reads the status line (reasonId) through its
// aria-describedby; a field that already had focus (Enter pressed in it) gets it through the page
// announcer instead (focusOrSay), so the line is read once.
export function reveal(id: string, reasonId: string): void {
  const el = id === '' ? null : document.getElementById(id);
  el?.closest('details')?.setAttribute('open', '');
  focusOrSay(el, reasonId);
}

// invalidAria —— aria-invalid, and the status line as the description while invalid.
export function invalidAria(
  invalid: boolean, statusId: string,
): { 'aria-invalid': boolean; 'aria-describedby'?: string } {
  return invalid ? { 'aria-invalid': true, 'aria-describedby': statusId } : { 'aria-invalid': false };
}
