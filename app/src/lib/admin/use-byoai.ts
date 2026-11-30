// use-byoai —— state hook for BYOAIEditor.
// Initial value is read from sessionStore (/me); save → PUT /byoai → makes
// sessionStore refetch.
//
// zustand refactor: BYOAI form state is per-form (baseline resets to /me on
// every mount), not backed by a global store; but the baseline goes through
// the app-wide shared sessionStore.

import { useCallback, useEffect, useRef, useState } from 'react';

import { adminAPI, SettingsViewSchema, type BYOAIUpdateInput, type MeView } from '@/lib/api/admin';
import { sessionStore } from '@/lib/admin/use-admin-session';
import { useResource } from '@/lib/state/create-resource-store';
import { useErrorText } from '@/lib/ui/error-text';

export type BYOAIProvider = 'claude' | 'openai' | 'gemini';

export interface BYOAIState {
  enabled: boolean;
  providers: BYOAIProvider[];
  blurb: string;
}

export interface BYOAIHook {
  state: BYOAIState;
  loading: boolean;
  saving: boolean;
  error: string | null;
  // setEnabled —— the switch: saves only the on/off flip, at once, and moves the switch when the
  // server says yes. Unsaved provider/blurb edits stay unsaved.
  setEnabled: () => Promise<boolean> | undefined;
  toggleProvider: (p: BYOAIProvider) => void;
  setBlurb: (v: string) => void;
  save: () => Promise<boolean>;
}

const DEFAULT: BYOAIState = {
  enabled: false,
  providers: ['claude', 'openai'],
  blurb: '',
};

export function useBYOAI(): BYOAIHook {
  const session = useResource(sessionStore);
  const ensureLoaded = session.ensureLoaded;
  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);

  const [state, setState] = useState<BYOAIState>(DEFAULT);
  const [saving, setSaving] = useState(false);
  // The failure itself; said in the page's language on the way out (error-text).
  const [failure, setError] = useState<unknown>(null);
  const errText = useErrorText();

  // Seed the BYOAI baseline into local form state the first time sessionStore becomes ready. Only
  // once: a later refetch (after the switch saves) must not wipe unsaved provider/blurb edits.
  const seeded = useRef(false);
  useEffect(() => {
    if (!seeded.current && session.status === 'ready' && session.data) {
      seeded.current = true;
      setState(byoaiFromMe(session.data));
    }
  }, [session.status, session.data]);

  const loading = session.status === 'idle' || session.status === 'loading';
  // Pessimistic: PUT /byoai writes all three fields, so it carries the last server-loaded providers
  // and blurb (never the unsaved edits) with the new enabled. The switch moves only on success; a
  // failure leaves it where the server is and shows the error. A press while loading is ignored.
  const setEnabled = useCallback(() => {
    const me = sessionStore.getState().data;
    if (loading || !me) return undefined;
    const server = byoaiFromMe(me);
    const next = { ...server, enabled: !server.enabled };
    return doSave(next, setSaving, setError).then((ok) => {
      if (ok) setState((s) => ({ ...s, enabled: next.enabled }));
      return ok;
    });
  }, [loading]);
  const toggleProvider = useCallback((p: BYOAIProvider) => {
    setState((s) => ({ ...s, providers: nextProviders(s.providers, p) }));
  }, []);
  const setBlurb = useCallback((blurb: string) => setState((s) => ({ ...s, blurb })), []);
  const save = useCallback(() => doSave(state, setSaving, setError), [state]);
  return {
    state,
    loading,
    saving,
    error: failure === null ? session.error : errText(failure),
    setEnabled,
    toggleProvider,
    setBlurb,
    save,
  };
}

async function doSave(
  state: BYOAIState,
  setSaving: (b: boolean) => void,
  setErr: (e: unknown) => void,
): Promise<boolean> {
  setSaving(true);
  setErr(null);
  try {
    const body: BYOAIUpdateInput = {
      enabled: state.enabled,
      providers: state.providers,
      blurb: state.blurb,
    };
    // PUT /byoai returns the settings slice ({ai,byoai,monitoring_enabled}), not the full MeView.
    await adminAPI.put('/byoai', body, SettingsViewSchema);
    await sessionStore.getState().refresh();
    return true;
  } catch (e) {
    setErr(e);
    return false;
  } finally {
    setSaving(false);
  }
}

function byoaiFromMe(me: MeView): BYOAIState {
  const known = new Set<string>(['claude', 'openai', 'gemini']);
  const filtered = me.settings.byoai.providers.filter(
    (p): p is BYOAIProvider => known.has(p),
  );
  return {
    enabled: me.settings.byoai.enabled,
    providers: filtered.length === 0 ? ['claude'] : filtered,
    blurb: me.settings.byoai.public_blurb,
  };
}

function nextProviders(cur: readonly BYOAIProvider[], p: BYOAIProvider): BYOAIProvider[] {
  const has = cur.includes(p);
  const next = has ? cur.filter((x) => x !== p) : [...cur, p];
  return next.length === 0 ? [p] : next;
}
