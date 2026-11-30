import { describe, expect, it } from 'vitest';

import { APIError } from '@/lib/api/api-error';
import { errorKey, fieldOf } from '@/lib/ui/error-text';

describe('errorKey', () => {
  it('says the backend code before the status', () => {
    expect(errorKey(new APIError(409, 'role_name_taken', 'role name already taken'))).toBe('roleNameTaken');
    expect(errorKey(new APIError(409, 'code_taken', 'code already exists'))).toBe('codeTaken');
  });
  it('says "gone" for every not-found code', () => {
    for (const c of ['not_found', 'build_not_found', 'code_not_found', 'embed_not_found', 'keypair_not_found',
      'mcp_server_not_found', 'output_not_found', 'page_not_found', 'parent_not_found', 'post_not_found',
      'prompt_not_found', 'raw_not_found', 'role_not_found', 'wiki_not_found', 'writing_not_found']) {
      expect(errorKey(new APIError(404, c, ''))).toBe('gone');
    }
  });
  it('gives the request, recovery and genre codes their own keys', () => {
    expect(errorKey(new APIError(400, 'invalid_body', ''))).toBe('invalidBody');
    expect(errorKey(new APIError(502, 'recovery_send_failed', ''))).toBe('recoverySendFailed');
    expect(errorKey(new APIError(404, 'unknown_genre', ''))).toBe('unknownGenre');
  });
  it('falls back to the status for a code it does not know', () => {
    expect(errorKey(new APIError(409, 'conflict', ''))).toBe('conflict');
    expect(errorKey(new APIError(503, '', ''))).toBe('server');
    expect(errorKey(new TypeError('fetch failed'))).toBe('network');
  });
});

describe('fieldOf', () => {
  it('names the field a code is about, null otherwise', () => {
    expect(fieldOf(new APIError(409, 'handle_taken', ''))).toBe('handle');
    expect(fieldOf(new APIError(400, 'parent_cycle', ''))).toBe('parent');
    expect(fieldOf(new APIError(409, 'conflict', ''))).toBeNull();
    expect(fieldOf(new Error('x'))).toBeNull();
  });
});
