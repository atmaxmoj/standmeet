// owner-check —— the answer to "does my AI work": the page asks the owner's provider for its models
// with the saved key (the server holds it), and the answer is the check. Works, wrong key (the
// provider refused it), can't reach the provider, or can't tell (this provider gives no list).

import { create } from 'zustand';

import { APIError } from '@/lib/api/api-error';
import { listOwnerModels } from '@/lib/inference/list-models';

export type CheckState = 'unchecked' | 'works' | 'badKey' | 'noReach' | 'cantTell';

// The last answer lives in a store, not in the panel: a save refreshes the session, which remounts
// the page around the panel, and the answer must still be there when it comes back.
interface CheckStore { state: CheckState; set: (s: CheckState) => void }
export const useOwnerCheck = create<CheckStore>((set) => ({
  state: 'unchecked', set: (state) => set({ state }),
}));

const CHECK_OF_CODE: Record<string, CheckState> = { models_forbidden: 'badKey', provider_unreachable: 'noReach' };

export async function runCheck(): Promise<CheckState> {
  try {
    await listOwnerModels();
    return 'works';
  } catch (e) {
    return CHECK_OF_CODE[e instanceof APIError ? e.code : ''] ?? 'cantTell';
  }
}
