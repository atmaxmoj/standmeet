// use-provider-alerts —— the switch for the daily provider check and its mail
// (GET / PUT /admin/providers/alerts). Saves on flip: the switch is the action.

import { useEffect } from 'react';

import { z } from 'zod';

import { adminAPI } from '@/lib/api/admin';
import { createResourceStore, useResource } from '@/lib/state/create-resource-store';

const AlertsSchema = z.object({ enabled: z.boolean() });
type Alerts = z.infer<typeof AlertsSchema>;

const alertsStore = createResourceStore<Alerts>({
  name: 'provider-alerts',
  fetcher: () => adminAPI.get('/providers/alerts', AlertsSchema),
});

export interface ProviderAlerts {
  enabled: boolean;
  loading: boolean;
  toggle: () => Promise<void>;
}

export function useProviderAlerts(): ProviderAlerts {
  const r = useResource(alertsStore);
  const ensureLoaded = r.ensureLoaded;
  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);
  // On until the saved value arrives: that is the column's default.
  const enabled = r.data?.enabled ?? true;
  return {
    enabled,
    loading: r.data === null || r.data === undefined,
    toggle: async () => {
      const saved = await adminAPI.put('/providers/alerts', { enabled: !enabled }, AlertsSchema);
      alertsStore.getState().mutate(() => saved);
    },
  };
}
