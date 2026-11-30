// admin-roles.spec.ts — /admin/roles UI-driven CRUD.
//
// User story:
//   1. after claim, the publicRow role is already seeded, appears in role-list with
//      [system] pill
//   2. owner clicks "+ new role" to open a modal → fills name + corpus URI globs →
//      create → the new role appears in the list
//   3. the publicRow's delete button is not rendered; a self-created role can be deleted
//   4. the corpus / skills / mcp / codes counts on the /admin/roles cards are correct

import { test, expect } from '@/fixtures/test';
import type { Page, Playwright } from '@playwright/test';

import { claim, login as loginAPI } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { gotoAdminSection } from '@/fixtures/navigate';
import { createPrompt } from '@/fixtures/prompts';
import { createRole, openRole } from '@/fixtures/roles';
import { expectSuccessToast } from '@/fixtures/toast';

// #103: a prompt in the library + a non-builtin role to attach it to via the role card.
const PROMPT_NAME = 'greeter-persona';

const OWNER = {
  email: 'roles-admin@example.com',
  password: 'correct-horse-battery-staple',
  handle: 'rolesadmin',
  fullName: 'Roles Admin Owner',
};

test.use({ ownerCredentials: { email: OWNER.email, password: OWNER.password } });

test.describe('admin roles', () => {
  test.beforeAll(async ({ playwright }) => {
    await initOwner(playwright);
  });

  test('public role seeded on claim is listed with [system] pill', async ({ adminPage }) => {
    await openRoles(adminPage);
    const publicRow = adminPage.getByTestId('role-row-public');
    // The pill is on the closed row; the settings open under the role's name.
    await expect(publicRow.getByTestId('role-system-pill')).toBeVisible();
    await expect(publicRow.getByTestId('role-meta-corpus')).toHaveCount(0);
    await openRole(adminPage, 'public');
    // The public identity **has no allowlist**: it reads whatever the owner has
    // published, gated per-note by that note's own toggle (F-D-7). This used to assert
    // `3 URIs` — those three globs were a second, seeded dataset planted at claim time,
    // and they were exactly what let a codeless stranger read notes marked PRIVATE. The
    // card now states where the real scope actually comes from.
    await expect(publicRow.getByTestId('role-meta-corpus')).toContainText('what is set to everyone');
  });

  test('public role has no delete button', async ({ adminPage }) => {
    await openRoles(adminPage);
    const row = await openRole(adminPage, 'public');
    await expect(row.getByTestId('role-meta-corpus')).toBeVisible();
    await expect(row.getByTestId('role-delete-public')).toHaveCount(0);
  });

  test('create a new role via UI → appears in list', async ({ adminPage }) => {
    await openRoles(adminPage);
    await adminPage.getByTestId('role-new').click();
    const modal = adminPage.getByTestId('role-create-modal');
    await expect(modal).toBeVisible();
    await modal.getByTestId('role-field-name').fill('recruiter-default');
    await modal.getByTestId('role-field-description').fill('hiring loops');    // What it can read is a checkbox tree; the list written by hand sits behind a disclosure.
    await modal.getByText(/write the list by hand/i).click();
    await modal.getByTestId('role-field-corpus-uris').fill(
      ['wiki://thinking/**', 'output://publicRow/**'].join('\n'),
    );
    await modal.getByTestId('role-create-submit').click();
    await expect(modal).not.toBeVisible({ timeout: 5_000 });
    const created = adminPage.getByTestId('role-row-recruiter-default');
    await expect(created).toBeVisible();
    // A role just created opens itself: its settings are on screen without a press.
    await expect(created.getByTestId('role-toggle-recruiter-default')).toHaveAttribute('aria-expanded', 'true');
    await expect(created.getByTestId('role-meta-corpus')).toContainText('2 places');
  });

  // Failure-surfacing guard: when a duplicate-name create is rejected by the backend
  // (409), the owner must see an error toast, and the modal must stay open so they can
  // fix it — previously the mutation was swallowed into a plain `false`, the modal
  // closed regardless of success or failure, and a failure went silent as if it had
  // succeeded.
  test('duplicate role name → error toast + modal stays open (surfaced, not silent)', async ({ adminPage }) => {
    await openRoles(adminPage);
    await adminPage.getByTestId('role-new').click();
    const modal = adminPage.getByTestId('role-create-modal');
    await expect(modal).toBeVisible();
    // recruiter-default was already created in the previous test → the same name
    // must be rejected.
    await modal.getByTestId('role-field-name').fill('recruiter-default');
    await modal.getByTestId('role-field-description').fill('dup');
    await modal.getByText(/write the list by hand/i).click();
    await modal.getByTestId('role-field-corpus-uris').fill('wiki://thinking/**');
    await modal.getByTestId('role-create-submit').click();
    // The refusal is said right under the name field (marked invalid), not as a toast.
    await expect(modal.getByText(/already exists/i)).toBeVisible();
    await expect(modal.getByTestId('role-field-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(modal, 'modal stays open on failure (not closed as if it saved)').toBeVisible();
    await adminPage.keyboard.press('Escape'); // clean up so it doesn't affect the delete test below
  });

  test('roles are closed rows and one opens at a time', oneRoleOpensAtATime);

  test('opening a role below an open one keeps its head in view', headStaysInView);

  test('delete a non-builtin role', async ({ adminPage }) => {
    await openRoles(adminPage);
    // role created in prior test inside same describe block
    const row = await openRole(adminPage, 'recruiter-default');
    // A role cannot be got back, so the delete asks in place first: delete → confirm.
    await row.getByTestId('role-delete-recruiter-default').click();
    await row.getByTestId('role-delete-recruiter-default-confirm').click();
    await expect(row).toHaveCount(0, { timeout: 5_000 });
  });

  test('#103 role card shows the attached-prompt picker and editing it persists', promptPickerPersists);
});

async function promptPickerPersists({ adminPage }: { adminPage: Page }): Promise<void> {
  await openRoles(adminPage);
  const row = await openRole(adminPage, 'greeter');
  await expect(row).toBeVisible({ timeout: 5_000 });
  const picker = row.getByTestId('role-prompt-greeter');
  // starts unattached (— none —)
  await expect(picker).toHaveValue('');
  // attach the library prompt by its visible name → wait for the success toast so the PUT has
  // landed before we reload (else the reload races the async updateRole and reads stale state).
  await picker.selectOption({ label: PROMPT_NAME });
  await expectSuccessToast(adminPage, /Prompt updated/);
  // reload the section → the choice persisted (PUT round-tripped prompt_id)
  await adminPage.reload();
  await openRoles(adminPage);
  const persisted = (await openRole(adminPage, 'greeter')).getByTestId('role-prompt-greeter');
  await expect(persisted).not.toHaveValue('');
  const selected = await persisted.locator('option:checked').textContent();
  expect(selected).toContain(PROMPT_NAME);
}

// A closed role carries no settings, so at most one role's save buttons are on the page.
async function oneRoleOpensAtATime({ adminPage }: { adminPage: Page }): Promise<void> {
  await openRoles(adminPage);
  const greeter = adminPage.getByTestId('role-toggle-greeter');
  const pub = adminPage.getByTestId('role-toggle-public');
  await expect(greeter).toHaveAttribute('aria-expanded', 'false');
  await expect(adminPage.getByTestId('role-dock-save')).toHaveCount(0);
  await greeter.click();
  await expect(greeter).toHaveAttribute('aria-expanded', 'true');
  await expect(adminPage.getByTestId('role-dock-save')).toHaveCount(1);
  await pub.click();
  await expect(pub, 'opening another role...').toHaveAttribute('aria-expanded', 'true');
  await expect(greeter, '...closes the first').toHaveAttribute('aria-expanded', 'false');
  await expect(adminPage.getByTestId('role-dock-save')).toHaveCount(1);
}

// Open the upper role, scroll to the foot of its settings, click the role below it. The open
// role closes, the page jumps, and the clicked head must still be on screen afterwards.
async function headStaysInView({ adminPage }: { adminPage: Page }): Promise<void> {
  // Short viewport: the open role's settings are taller than the screen, so collapsing it
  // moves the clicked head away unless the click scrolls it back.
  await adminPage.setViewportSize({ width: 1280, height: 520 });
  await openRoles(adminPage);
  const a = adminPage.getByTestId('role-toggle-greeter');
  const b = adminPage.getByTestId('role-toggle-public');
  const [upper, lower] = (await a.boundingBox())!.y < (await b.boundingBox())!.y ? [a, b] : [b, a];
  await upper.click();
  await expect(upper).toHaveAttribute('aria-expanded', 'true');
  await lower.scrollIntoViewIfNeeded();
  await lower.click();
  await expect(lower).toHaveAttribute('aria-expanded', 'true');
  await expect(upper).toHaveAttribute('aria-expanded', 'false');
  const box = (await lower.boundingBox())!;
  const vp = adminPage.viewportSize()!;
  expect(box.y, 'clicked head is not above the viewport').toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, 'clicked head is not below the viewport').toBeLessThanOrEqual(vp.height);
}

async function initOwner(playwright: Playwright): Promise<void> {
  resetInstance();
  const request = await playwright.request.newContext();
  await claim(request, findSetupToken(), {
    email: OWNER.email, password: OWNER.password,
    handle: OWNER.handle, fullName: OWNER.fullName,
  });
  const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
  await createPrompt(request, csrf, { name: PROMPT_NAME, body: 'be warm and brief' });
  await createRole(request, csrf, { name: 'greeter', description: 'plain role' });
  await request.dispose();
}

async function openRoles(page: Page): Promise<void> {
  await gotoAdminSection(page, 'roles');
  await page.waitForURL('**/admin/roles', { timeout: 5_000 });
}
