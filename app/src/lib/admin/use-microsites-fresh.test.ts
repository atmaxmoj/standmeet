// use-microsites-fresh.test.ts —— a NEW page (/admin/edit/new) never writes into an existing page.
// The editor passes FreshSlugs; a slug not in it must be created: a 409 refuses, `home` is refused
// before any request, and no file is written. An existing page (no FreshSlugs) keeps the 409 =
// "already exists, write to it" path.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), deleteVoid: vi.fn() }));
vi.mock('@/lib/api/admin', () => ({ adminAPI: api }));

import { APIError } from '@/lib/api/api-error';
import { stageFiles, type FreshSlugs } from '@/lib/admin/use-microsites';

const FILES = { 'App.tsx': 'export default () => null;' };
const taken = () => new APIError(409, 'slug_taken', 'slug taken');

beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue({ items: [], next_cursor: null, files: {}, build_id: 'b1', status: 'built' });
  api.put.mockResolvedValue({});
});

describe('stageFiles with a fresh slug', () => {
  it('refuses a taken slug and writes nothing', async () => {
    api.post.mockRejectedValueOnce(taken());
    await expect(stageFiles('page-a', FILES, () => undefined, new Set())).rejects.toMatchObject({ code: 'slug_taken' });
    expect(api.put).not.toHaveBeenCalled();
  });

  it('refuses home before any request', async () => {
    await expect(stageFiles('home', FILES, () => undefined, new Set())).rejects.toMatchObject({ code: 'home_reserved' });
    expect(api.post).not.toHaveBeenCalled();
    expect(api.put).not.toHaveBeenCalled();
  });

  it('remembers a created slug, so the next build writes to it', async () => {
    const fresh: FreshSlugs = new Set();
    api.post.mockResolvedValueOnce({ slug: 'page-b' }).mockRejectedValueOnce(new Error('build stops here'));
    await expect(stageFiles('page-b', FILES, () => undefined, fresh)).rejects.toThrow('build stops here');
    expect(fresh.has('page-b')).toBe(true);
    api.post.mockRejectedValueOnce(taken()).mockRejectedValueOnce(new Error('build stops here'));
    await expect(stageFiles('page-b', FILES, () => undefined, fresh)).rejects.toThrow('build stops here');
    expect(api.put).toHaveBeenCalledTimes(2);
  });
});

describe('stageFiles on an existing page', () => {
  it('treats the 409 as "already exists" and writes', async () => {
    api.post.mockRejectedValueOnce(taken()).mockRejectedValueOnce(new Error('build stops here'));
    await expect(stageFiles('page-a', FILES, () => undefined)).rejects.toThrow('build stops here');
    expect(api.put).toHaveBeenCalledWith('/microsites/page-a/files', { path: 'App.tsx', content: FILES['App.tsx'] }, expect.anything());
  });
});
