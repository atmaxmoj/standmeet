// use-presets —— fetches the provider preset list
// (GET /admin/ai-provider/presets) once.
//
// Two surfaces use it: the default form, and the new-row form in the
// provider table. Returns null = not fetched yet (the caller shows a
// skeleton for this); on failure it toasts and stays null — with no preset
// list there's no way to pick a provider.

'use client';

import { useEffect, useState } from 'react';

import { fetchAIProviderPresets, type AIProviderPresetView } from '@/lib/api/admin';
import { useErrorText } from '@/lib/ui/error-text';
import { useEffectErrorToast } from '@/lib/ui/toast';

export function usePresets(): readonly AIProviderPresetView[] | null {
  return usePresetsState().presets;
}

// usePresetsState —— the same read, plus whether it failed: a caller holding a place for the list
// (the default form) settles to its "did not load" line instead of loading forever.
export function usePresetsState(): { presets: readonly AIProviderPresetView[] | null; failed: boolean } {
  const [presets, setPresets] = useState<AIProviderPresetView[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const errText = useErrorText();
  useEffect(() => {
    fetchAIProviderPresets()
      .then((list) => setPresets(list))
      .catch((e: unknown) => {
        setErr(errText(e));
      });
  }, [errText]);
  useEffectErrorToast(err);
  return { presets, failed: err !== null };
}

// endpointForPreset —— the base URL to fill in when a preset is selected
// (missing from the table = empty string, owner types it by hand).
export function endpointForPreset(
  name: string, presets: readonly AIProviderPresetView[],
): string {
  return presets.find((p) => p.name === name)?.base_url ?? '';
}
