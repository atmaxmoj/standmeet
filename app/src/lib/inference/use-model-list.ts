// use-model-list —— state machine for the "Load models" button. Shared by
// two panels: BYOAIPanel (visitor) + AIProviderPanel (admin owner).
//
// Three UI shapes:
//   1) options == null → text input, with a "Load models" button next to it
//   2) options != null → dropdown <select>, with a "↻" refetch + "type
//      manually" switch back to text input next to it
//   3) loading == true → button shows "loading…" disabled
//
// On failure: the caller passes onError(message) to pop a toast, and
// options stays as-is (still null, or still the previously loaded list).
//
// The network layer is list-models.ts; this only handles state.

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

import { APIError } from '@/lib/api/api-error';
import {
  listModels, listOwnerModels, modelErrorKey, ModelListError, type ListModelsInput,
} from '@/lib/inference/list-models';

// useOwnerModelError —— the owner panel's onError: the server's code said in the page's language
// (adminIntegrations.modelErrors.*, the gate's meaning set), never its English sentence.
export function useOwnerModelError(set: (message: string) => void): (msg: string, code: string) => void {
  const t = useTranslations('adminIntegrations.modelErrors');
  return useCallback((_msg: string, code: string) => set(t(modelErrorKey(code))), [set, t]);
}

export interface ModelListState {
  readonly options: readonly string[] | null;
  readonly loading: boolean;
}

export interface ModelListHook {
  state: ModelListState;
  // load —— resolves to the list it loaded ([] when it failed), so a submit can take the first model
  // in the same press (the gate's BYOAI submit).
  load: (input: ListModelsInput) => Promise<readonly string[]>;
  // loadOwn —— the owner's side: **sends no key**, the server asks upstream
  // with the key it has stored (F-R-11). The visitor side is the reverse
  // (the key travels with the request), so each path gets its own entry
  // point rather than one entry point with a flag.
  loadOwn: () => Promise<void>;
  reset: () => void;
}

// onError's code —— the server's error code (ModelListError), '' when there is none: a visitor
// panel words it in the page's language; the owner's panel shows the message.
export function useModelList(onError: (msg: string, code: string) => void): ModelListHook {
  const [options, setOptions] = useState<readonly string[] | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (input: ListModelsInput): Promise<readonly string[]> => {
    setLoading(true);
    try {
      const models = await listModels(input);
      setOptions(models);
      return models;
    } catch (e) {
      onError(e instanceof Error ? e.message : '', e instanceof ModelListError ? e.code : '');
      return [];
    } finally {
      setLoading(false);
    }
  }, [onError]);

  const loadOwn = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setOptions(await listOwnerModels());
    } catch (e) {
      // The owner's route goes through adminAPI, whose APIError carries the same providermodels code.
      onError(e instanceof Error ? e.message : '', e instanceof APIError ? e.code : '');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  const reset = useCallback(() => setOptions(null), []);

  return { state: { options, loading }, load, loadOwn, reset };
}
