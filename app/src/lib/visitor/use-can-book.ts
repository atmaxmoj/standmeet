// useCanBook —— whether this visitor's session carries the booking tool. The session's tool_specs
// list only the tools that are really usable, so `calendar_book` is there only once the owner's
// calendar is connected (and the code grants it). Read after mount: the session lives in
// localStorage, which the server render cannot see.

'use client';

import { useEffect, useState } from 'react';
import { loadStoredSession } from '@standmeet/sdk';

const BOOKING_TOOL = 'calendar_book';

export function useCanBook(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => {
    setCan((loadStoredSession()?.tool_specs ?? []).some((s) => s.name === BOOKING_TOOL));
  }, []);
  return can;
}
