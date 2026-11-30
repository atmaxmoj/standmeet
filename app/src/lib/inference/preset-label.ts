// presetLabel —— one name per provider: the sdk-core preset's label ("Anthropic Claude"), the same
// one the gate, the setup wizard, the admin provider book and the SDK key panel show. An id with no
// preset shows as itself.

import { lookupPreset } from '@standmeet/sdk-core';

export function presetLabel(id: string): string {
  return lookupPreset(id)?.label ?? id;
}
