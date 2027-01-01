// upgrade-provider-health.spec.ts — an old volume + new code: the deploy carries
// `2026-12-31-provider-health.sql` (four health columns on `owner_providers`, one switch on
// `owners`).
//
// Method (mirrors upgrade-monitoring-enabled-column): on a DB that already has an owner and a
// provider, roll back to the real pre-upgrade shape — drop the columns AND delete this
// migration's ledger row — then restart the backend (= deploy). The migration must reach the
// instance through the real mechanism, never applied by the test itself.
//
// Serial (workers:1): the DB is briefly in the old shape mid-run. Do not parallelize.

import { test, expect } from '@/fixtures/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import {
  execSQL, findSetupToken, querySQL, resetInstance, restartBackend,
} from '@/fixtures/instance';
import { createProvider } from '@/fixtures/providers';

// Both migrations of provider health: the second (the "mailed" mark) alters the same table, so an
// instance without the first has neither.
const MIGRATIONS = ['2026-12-31-provider-health.sql', '2027-01-01-provider-alert-mailed.sql'];
const PROVIDER_COLUMNS = [
  'health_state', 'health_detail', 'health_checked_at', 'health_probed_at', 'health_mailed_event',
];
const OWNER_COLUMN = 'provider_alerts_enabled';
const LABEL = 'carried-over';

const OWNER = {
  email: 'provider-health-upgrader@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'providerhealthupgrader',
  fullName: 'Provider Health Upgrader',
};

const count = (sql: string): number => Number(querySQL(sql));
const columns = (): number => count(
  'SELECT count(*) FROM information_schema.columns WHERE '
  + `(table_name='owner_providers' AND column_name IN ('${PROVIDER_COLUMNS.join("','")}')) `
  + `OR (table_name='owners' AND column_name='${OWNER_COLUMN}')`,
);
const ledgerRows = (): number =>
  count(`SELECT count(*) FROM schema_migrations WHERE name IN ('${MIGRATIONS.join("','")}')`);

test.describe('upgrade · deploying the new version adds provider health to a live instance', () => {
  test.describe.configure({ mode: 'serial', timeout: 300_000 });

  test.beforeAll(async ({ playwright }) => {
    const request = await playwright.request.newContext();
    resetInstance();
    await claim(request, findSetupToken(), OWNER);
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    await createProvider(request, csrf, {
      label: LABEL, provider: 'anthropic', endpoint: 'http://llm-gateway:9300',
      model: 'mock-model-carried', key: 'sk-carry-000000000000',
    });
    await request.dispose();
  });

  // Safety net: if a test dies mid-run the DB is left in the old shape; one more restart fixes it.
  test.afterAll(() => { restartBackend(); });

  test('an old volume + a deploy of the new version → the deploy applies the schema', () => {
    // Roll back to the pre-upgrade shape — it must actually take effect, or this is a fake,
    // permanently-green upgrade test.
    for (const c of PROVIDER_COLUMNS) execSQL(`ALTER TABLE owner_providers DROP COLUMN IF EXISTS ${c}`);
    execSQL(`ALTER TABLE owners DROP COLUMN IF EXISTS ${OWNER_COLUMN}`);
    execSQL(`DELETE FROM schema_migrations WHERE name IN ('${MIGRATIONS.join("','")}')`);
    expect(columns(), 'pre-state not built: a column is still there').toBe(0);
    expect(ledgerRows(), 'pre-state not built: the ledger still has the row').toBe(0);

    // Upgrade = deploy. No other action.
    restartBackend();

    expect(columns()).toBe(PROVIDER_COLUMNS.length + 1);
    expect(ledgerRows()).toBe(MIGRATIONS.length);
  });

  test('…and the existing rows come out as decided: the provider not failing, the alerts on', () => {
    // The probe job runs when the backend starts, so the carried-over provider may already have
    // had its first probe by now: never checked ('') or answering ('ok'), never failing.
    expect(querySQL(
      `SELECT health_state IN ('', 'ok') FROM owner_providers WHERE label = '${LABEL}'`,
    ).trim(), 'a provider that was there before the upgrade is kept and is not marked failing')
      .toBe('t');
    expect(querySQL(`SELECT ${OWNER_COLUMN} FROM owners WHERE handle = '${OWNER.handle}'`).trim(),
      'the owner is told about a failing provider unless they switch it off').toBe('t');
  });
});
