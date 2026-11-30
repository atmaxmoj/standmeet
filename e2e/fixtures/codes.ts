// codes.ts —— helper for admin POST /api/admin/codes to create an access code.
//
// A.3-IAM-5: a code only carries assumed_role_id; when unset the backend
// defaults to binding the owner's public role. For ACL tests, pair with
// fixtures/roles.ts to create a role first, then pass assumed_role_id.

import { expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';

import { gotoAdminSection } from '@/fixtures/navigate';

const BACKEND = process.env['BACKEND_URL'] ?? 'http://localhost:8000';

/** Issue a code bound to `bundle` by clicking through the codes panel, and read the
 *  code off the screen.
 *
 *  A visitor enters with a code, and the code is what carries the bundle — so a block
 *  test needs one before it can have a session at all. This goes through the panel
 *  rather than POSTing, because a spec that mutates through an API stays green on an
 *  instance where the owner has no way to do the thing at all. */
export async function issueCodeForBundleViaUI(
  adminPage: Page, bundle: string,
): Promise<string> {
  // A fresh code string per call. A code is globally unique, so deriving it from the
  // bundle name alone means the second call in a file silently fails to issue and the
  // spec goes on holding a code from the first — which then fails somewhere else,
  // looking like an isolation bug rather than a duplicate.
  issued += 1;
  const code = `${bundle.toUpperCase()}-${String(issued).padStart(3, '0')}`;
  await gotoAdminSection(adminPage, 'codes');
  await adminPage.getByRole('button', { name: /new code/i }).click();
  await adminPage.getByTestId('code-input').fill(code);
  await adminPage.getByTestId('code-label').fill(bundle);
  // The group picker sits behind the form's "how the AI behaves" disclosure.
  await adminPage.getByText(/^how the AI behaves/i).click();
  await adminPage.getByTestId('code-bundle-select').selectOption(bundle);
  await adminPage.getByTestId('code-create').click();

  // Assert the card landed rather than returning the string we typed: the code opens a
  // visitor session next, and a spec holding a code the panel never issued fails two
  // steps later with an unrelated-looking error. A code is a collapsed row; its card opens from
  // the row's toggle (the button named with the code), and the bundle sits in the card's "more".
  await expect(adminPage.getByTestId(`code-row-${code}`), 'the panel issued the code')
    .toBeVisible({ timeout: 10_000 });
  await adminPage.getByRole('button', { name: code, exact: true }).click();
  const card = adminPage.getByTestId(`code-card-${code}`);
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.getByText(/^more ·/).click();
  // The BINDING, checked where it was made. `toContainText(bundle)` would not do it:
  // the label is the bundle name too, so that assertion passes on a code carrying no
  // bundle at all — and the failure then surfaces as a missing expander three steps
  // away. This reads the control that only exists once a bundle is really attached.
  await expect(card.getByTestId('code-expand'),
    'the issued code carries the bundle that was picked').toBeVisible({ timeout: 10_000 });
  return code;
}

// issued —— how many codes this worker has issued, for unique code strings.
let issued = 0;

export interface CreateCodeInput {
  code: string;
  label: string;
  purpose?: string;
  assumed_role_id?: string | null;
  prompt_id?: string | null;
  ghosts?: string[];
  max_members?: number | null;
  max_turns_per_session?: number | null;
  max_bookings?: number | null;
  // provider_id —— this code's inference provider. Unset = inherit (role, then the owner's
  // default). The code wins over the role: it is the ticket that was handed out.
  provider_id?: string | null;
  // slug —— the landing path (/c/<slug>). Unset = a generated one.
  slug?: string;
  // expires_at —— RFC3339; unset = never. codes.set_expiry moves or clears it later.
  expires_at?: string;
}

export interface CodeView {
  id: string;
  code: string;
  label: string;
  status: string;
  assumed_role_id: string;
  prompt_id?: string | null;
}

export async function createCode(
  request: APIRequestContext,
  csrf: string,
  input: CreateCodeInput,
): Promise<CodeView> {
  const res = await request.post(`${BACKEND}/api/admin/codes`, {
    headers: { 'X-Csrftoken': csrf },
    data: {
      code: input.code,
      label: input.label,
      purpose: input.purpose ?? '',
      ghosts: input.ghosts ?? [],
      max_members: input.max_members ?? null,
      max_turns_per_session: input.max_turns_per_session ?? null,
      max_bookings: input.max_bookings ?? null,
      assumed_role_id: input.assumed_role_id ?? null,
      prompt_id: input.prompt_id ?? null,
      provider_id: input.provider_id ?? null,
      slug: input.slug ?? '',
      expires_at: input.expires_at ?? '',
    },
  });
  if (res.status() !== 201) throw new Error(`create code failed: ${res.status()}`);
  return await res.json() as CodeView;
}

// findCode —— the code whose string is `code`, read from the admin list (any status). The list
// pages on the server (docs/design/paging.md), so it searches (?q=) instead of scanning page 1.
export async function findCode(
  request: APIRequestContext, csrf: string, code: string,
): Promise<CodeView> {
  const res = await request.get(`${BACKEND}/api/admin/codes/?q=${encodeURIComponent(code)}`, {
    headers: { 'X-Csrftoken': csrf },
  });
  if (!res.ok()) throw new Error(`list codes: ${res.status()}`);
  const { items } = await res.json() as { items: CodeView[] };
  const hit = items.find((c) => c.code === code);
  if (!hit) throw new Error(`code ${code} not found`);
  return hit;
}

// embedCode —— seed an embed that exposes codeID (setup for specs about the embeds list).
export async function embedCode(
  request: APIRequestContext, csrf: string, codeID: string, label: string,
): Promise<void> {
  const res = await request.post(`${BACKEND}/api/admin/embeds/`, {
    headers: { 'X-Csrftoken': csrf }, data: { code_id: codeID, label },
  });
  if (res.status() !== 201) throw new Error(`create embed failed: ${res.status()}`);
}

// revokeCode —— revoke a code. Revoked and non-existent are **two different**
// rejections (F-D-6 split the merged "invalid or revoked": someone who mistyped
// re-pastes, someone whose code was revoked goes and asks for a new one), so a
// spec on the visitor side needs to be able to really produce the "revoked" state.
export async function revokeCode(
  request: APIRequestContext, csrf: string, codeID: string,
): Promise<void> {
  const res = await request.post(`${BACKEND}/api/admin/codes/${codeID}/revoke`, {
    headers: { 'X-Csrftoken': csrf },
  });
  if (!res.ok()) throw new Error(`revoke code failed: ${res.status()}`);
}

// rotateCode —— change a code's STRING (leak recovery): PATCH /codes/{id}/code. Returns the updated
// code row (carrying the new string). The old string stops resolving and the code's live sessions die.
export async function rotateCode(
  request: APIRequestContext, csrf: string, codeID: string, newCode: string,
): Promise<CodeView> {
  const res = await request.patch(`${BACKEND}/api/admin/codes/${codeID}/code`, {
    headers: { 'X-Csrftoken': csrf }, data: { code: newCode },
  });
  if (!res.ok()) throw new Error(`rotate code failed: ${res.status()}`);
  return await res.json() as CodeView;
}

// rotateCodeStatus —— status-only, for asserting a collision (409) or other rejection.
export async function rotateCodeStatus(
  request: APIRequestContext, csrf: string, codeID: string, newCode: string,
): Promise<number> {
  const res = await request.patch(`${BACKEND}/api/admin/codes/${codeID}/code`, {
    headers: { 'X-Csrftoken': csrf }, data: { code: newCode },
  });
  return res.status();
}

// setCodeMicrosite —— bind a code to a microsite (the admin "which page this code opens"), so
// presenting the code lands the visitor on /p/<slug>. Mirrors use-codes.ts setMicrosite (PATCH).
export async function setCodeMicrosite(
  request: APIRequestContext, csrf: string, codeID: string, slug: string,
): Promise<void> {
  const res = await request.patch(`${BACKEND}/api/admin/codes/${codeID}/microsite`, {
    headers: { 'X-Csrftoken': csrf }, data: { slug },
  });
  if (!res.ok()) throw new Error(`bind code to microsite failed: ${res.status()}`);
}
