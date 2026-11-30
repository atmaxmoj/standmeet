// design-visitor-route-gone.spec.ts —— the visitor-states drawing board (/design/visitor) was a
// design-time page with fixed example values; no real route uses it, so it is not served.

import { test, expect } from '@/fixtures/test';
import { APP_BASE } from '@/fixtures/stack';

test('/design/visitor is not served', async ({ request }) => {
  const res = await request.get(`${APP_BASE}/design/visitor`);
  expect(res.status()).toBe(404);
});
