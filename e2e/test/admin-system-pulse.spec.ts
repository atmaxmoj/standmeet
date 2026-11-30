// admin-system-pulse.spec.ts -- Monitor/observability. GET /api/admin/stats/growth returns the real
// 14d corpus growth series + 7d delta + per-tier counts. Honest: no data still returns a zero
// series.
//
// The sidebar rail that drew these numbers (SystemPulse) was removed by design in the admin
// redesign, and its three cases went with it; the "today" page reads the same endpoint for its
// note and inbox counts.

import { test, expect } from '@/fixtures/test';
import type { Playwright } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { seedWiki } from '@/fixtures/corpus';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { initMCP } from '@/fixtures/mcp';

const BACKEND = process.env['BACKEND_URL'] ?? 'http://localhost:8000';
const OWNER = {
  email: 'alice@example.com', password: 'test-password-1234',
  handle: 'alice', fullName: 'Alice',
};

interface Growth {
  total: number;
  delta_7d: number;
  by_tier: { raw: number; wiki: number; output: number };
  series: { day: string; count: number }[];
}

async function initOwnerWithCorpus(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), OWNER);
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  const token = await createAPIToken(request, csrf, 'pulse-seed');
  const sid = await initMCP(request, token);
  // Two corpus entries (each seedWiki writes both raw + wiki) → at least 2 raw + 2 wiki
  // added today.
  await seedWiki(request, token, sid, { title: 'Pulse Doc One', body: 'growth pulse content one' });
  await seedWiki(request, token, sid, { title: 'Pulse Doc Two', body: 'growth pulse content two' });
  await request.dispose();
}

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });
test.describe('admin · corpus-growth stats', () => {
  test.beforeAll(async ({ playwright }) => { await initOwnerWithCorpus(playwright); });

  test('GET /api/admin/stats/growth returns real 14d corpus growth', async ({ adminPage }) => {
    const res = await adminPage.request.get(`${BACKEND}/api/admin/stats/growth`);
    expect(res.status(), 'growth endpoint 200').toBe(200);
    const g = await res.json() as Growth;

    // The per-tier counts are real (seeded >=2 raw + >=2 wiki).
    expect(g.by_tier.raw, 'raw count reflects seeded raws').toBeGreaterThanOrEqual(2);
    expect(g.by_tier.wiki, 'wiki count reflects seeded wikis').toBeGreaterThanOrEqual(2);
    expect(g.total, 'total = sum of tiers').toBe(
      g.by_tier.raw + g.by_tier.wiki + g.by_tier.output,
    );
    // A 14-day series, today (the last entry) has additions, and the 7d delta covers what
    // was just seeded.
    expect(g.series.length, '14-day series').toBe(14);
    expect(g.series[13]?.count, 'today has the seeded entries').toBeGreaterThanOrEqual(4);
    expect(g.delta_7d, '7d delta includes just-seeded entries').toBeGreaterThanOrEqual(4);
  });
});
