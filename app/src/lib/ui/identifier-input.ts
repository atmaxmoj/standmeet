// identifier-input —— the keyboard an identifier field needs (MWG forms): a URL, host, user name,
// email, IP, client id, model id, label or slug is typed exactly, so the phone keyboard must not
// capitalise, autocorrect or spell-check it, and a URL / email / port gets its own keyboard.
//
// Spread ID_INPUT on any identifier <input>. For a field known only by its name (supplier manifest
// fields carry names, not formats), idInputFor(name) also picks type / inputMode from the name.

import type { HTMLInputTypeAttribute, HTMLAttributes } from 'react';

export interface IdInputProps {
  autoCapitalize: string;
  autoCorrect: string;
  spellCheck: boolean;
  type?: HTMLInputTypeAttribute;
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
}

export const ID_INPUT: IdInputProps = { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false };

// First match wins: a name that says email gets the email keyboard, a URL the URL keyboard, a port
// the number pad. Anything else stays a text field with the three switches off.
const BY_NAME: readonly { test: RegExp; extra: Partial<IdInputProps> }[] = [
  { test: /e-?mail|from_address/i, extra: { type: 'email' } },
  { test: /url|endpoint|webhook|uri$/i, extra: { type: 'url' } },
  { test: /port$/i, extra: { type: 'text', inputMode: 'numeric' } },
];

export function idInputFor(name: string, format = ''): IdInputProps {
  const hit = BY_NAME.find((r) => r.test.test(format) || r.test.test(name));
  return { ...ID_INPUT, type: 'text', ...hit?.extra };
}
