// error-text —— a failed request, said in the page's language (P-i18n). The backend's own sentence
// is English and stays in the console (adminAPI logs it); the screen gets a message key picked by
// what the owner can do next, the same buckets adminAPI's humanFallback used.

'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';

import { APIError } from '@/lib/api/api-error';

export type ErrorKey =
  | 'generic' | 'network' | 'refused' | 'notFound' | 'conflict' | 'tooLarge' | 'tooMany' | 'server'
  | CodedKey;

type CodedKey =
  | 'promptNameTaken' | 'roleNameTaken' | 'mcpServerNameTaken' | 'skillNameTaken' | 'codeTaken'
  | 'slugTaken' | 'siblingNameTaken' | 'parentInTrash' | 'handleTaken' | 'emailTaken'
  | 'codeAlreadyEmbedded' | 'builtinReadonly' | 'parentCycle' | 'homeReserved' | 'labelRequired'
  | 'unknownScope' | 'storePolicyInvalid' | 'roleBuiltinImmutable' | 'promptBuiltinImmutable'
  | 'skillBuiltinImmutable' | 'providerIsDefault' | 'publicUrlInvalid' | 'mcpServerRefusedAuth'
  | 'mcpServerNoAnswer' | 'installFailed' | 'notInTrash' | 'i18nInvalid' | 'invalidManifest'
  | 'gone' | 'invalidBody' | 'recoverySendFailed' | 'unknownGenre' | 'ruleViolation';

// BY_CODE —— the backend's pinned machine codes (fp.Coded in backend/internal/**/ops) that reach an
// owner flow. A code says precisely what clashed, so it wins over the status bucket (Nielsen #9:
// an error names the problem and the way out). A code not listed falls back to its status.
const BY_CODE: Partial<Record<string, CodedKey>> = {
  prompt_name_taken: 'promptNameTaken', role_name_taken: 'roleNameTaken',
  mcp_server_name_taken: 'mcpServerNameTaken', skill_name_taken: 'skillNameTaken',
  code_taken: 'codeTaken', slug_taken: 'slugTaken', sibling_name_taken: 'siblingNameTaken',
  parent_in_trash: 'parentInTrash', handle_taken: 'handleTaken', email_taken: 'emailTaken',
  code_already_embedded: 'codeAlreadyEmbedded', builtin_readonly: 'builtinReadonly',
  parent_cycle: 'parentCycle', home_reserved: 'homeReserved', label_required: 'labelRequired',
  unknown_scope: 'unknownScope', store_policy_invalid: 'storePolicyInvalid',
  role_builtin_immutable: 'roleBuiltinImmutable', prompt_builtin_immutable: 'promptBuiltinImmutable',
  skill_builtin_immutable: 'skillBuiltinImmutable', provider_is_default: 'providerIsDefault',
  public_url_invalid: 'publicUrlInvalid', mcp_server_refused_auth: 'mcpServerRefusedAuth',
  mcp_server_no_answer: 'mcpServerNoAnswer', install_failed: 'installFailed', not_in_trash: 'notInTrash',
  i18n_invalid: 'i18nInvalid', invalid_manifest: 'invalidManifest',
  invalid_body: 'invalidBody', recovery_send_failed: 'recoverySendFailed', unknown_genre: 'unknownGenre',
  // One of the owner's hard writing rules refused the save; the findings are next to the editor.
  rule_violation: 'ruleViolation',
  // Every "<thing>_not_found" is the same situation for the owner, the item went away under them.
  not_found: 'gone', build_not_found: 'gone', code_not_found: 'gone', embed_not_found: 'gone',
  keypair_not_found: 'gone', mcp_server_not_found: 'gone', output_not_found: 'gone',
  page_not_found: 'gone', parent_not_found: 'gone', post_not_found: 'gone', prompt_not_found: 'gone',
  raw_not_found: 'gone', role_not_found: 'gone', wiki_not_found: 'gone', writing_not_found: 'gone',
};

// CodeField —— the form field a code is about. A form that has that field shows the reason right
// under it, marks it invalid and focuses it (useFieldError).
export type CodeField = 'name' | 'code' | 'slug' | 'handle' | 'email' | 'label' | 'parent';

const FIELD_OF_CODE: Partial<Record<string, CodeField>> = {
  prompt_name_taken: 'name', role_name_taken: 'name', mcp_server_name_taken: 'name',
  skill_name_taken: 'name', sibling_name_taken: 'name', code_taken: 'code',
  code_already_embedded: 'code', slug_taken: 'slug', home_reserved: 'slug', handle_taken: 'handle',
  email_taken: 'email', label_required: 'label', parent_cycle: 'parent', parent_in_trash: 'parent',
};

// fieldOf —— the field a failure names, or null (no code, or a code about no single field).
export function fieldOf(e: unknown): CodeField | null {
  return e instanceof APIError ? (FIELD_OF_CODE[e.code] ?? null) : null;
}

const BY_STATUS: Partial<Record<number, ErrorKey>> = {
  0: 'network', 400: 'refused', 403: 'refused', 404: 'notFound', 409: 'conflict',
  413: 'tooLarge', 422: 'refused', 429: 'tooMany',
};

// errorKeyForStatus —— the key for an HTTP status (null = no response status known).
export function errorKeyForStatus(status: number | null): ErrorKey {
  const s = status ?? -1;
  return BY_STATUS[s] ?? (s >= 500 ? 'server' : 'generic');
}

// errorKey —— a fetch that never landed throws a TypeError; adminAPI throws an APIError with the
// status and the backend's code (the code first, then the status); anything else is a plain failure.
export function errorKey(e: unknown): ErrorKey {
  if (e instanceof TypeError) return 'network';
  if (!(e instanceof APIError)) return errorKeyForStatus(null);
  return BY_CODE[e.code] ?? errorKeyForStatus(e.status);
}

// ShownError —— a failure whose message is already a sentence in the page's language (a component
// translated it with t() before throwing, e.g. source-register's plain400). It is shown as it is.
export class ShownError extends Error {}

// useErrorText —— (e) => the translated sentence (adminShell.errors.<key>), or a ShownError's own.
export function useErrorText(): (e: unknown) => string {
  const t = useTranslations('adminShell.errors');
  return useCallback((e: unknown) => (e instanceof ShownError ? e.message : t(errorKey(e))), [t]);
}

// useStoreErrorText —— the same for a resource/paged store, which keeps the failure as a string
// (for the log) plus its status: (error, errorStatus) => the sentence, or null when it did not fail.
export function useStoreErrorText(): (error: string | null, status: number | null) => string | null {
  const t = useTranslations('adminShell.errors');
  return useCallback(
    (error: string | null, status: number | null) => (error === null ? null : t(errorKeyForStatus(status))),
    [t],
  );
}
