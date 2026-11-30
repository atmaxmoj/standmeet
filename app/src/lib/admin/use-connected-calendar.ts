// use-connected-calendar —— which calendar supplier is connected, asked of each card's own /status
// (the backend holds the fact; nothing is copied). The booking policy applies to whichever calendar
// books, so its panel names that one, or none. null while the answer is on its way.

import { useEffect, useState } from 'react';

import { z } from 'zod';

import { adminAPI } from '@/lib/api/admin';

const StatusSchema = z.object({ connected: z.boolean() });

function connectedOrEmpty(id: string): Promise<string> {
  return adminAPI.get(`/suppliers/${id}/status`, StatusSchema)
    .then((s) => (s.connected ? id : ''), () => '');
}

export function useConnectedCalendar(ids: readonly string[]): string | null {
  const [hit, setHit] = useState<string | null>(null);
  const key = ids.join(' ');
  useEffect(() => {
    let live = true;
    const all = key.split(' ').filter((id) => id !== '').map(connectedOrEmpty);
    void Promise.all(all).then((r) => { if (live) setHit(r.find((id) => id !== '') ?? ''); });
    return () => { live = false; };
  }, [key]);
  return hit;
}
