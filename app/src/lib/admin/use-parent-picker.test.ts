// use-parent-picker.test.ts —— the writing being edited and its descendants are not offered as a
// parent (a loop). underOrSelf walks the loaded rows' parent links.

import { describe, expect, it } from 'vitest';

import { underOrSelf } from '@/lib/admin/use-parent-picker';

// a ← b ← c (c under b under a); d is a root; e ↔ f is a bad cycle in the data.
const PARENT = new Map([['a', ''], ['b', 'a'], ['c', 'b'], ['d', ''], ['e', 'f'], ['f', 'e']]);

describe('underOrSelf', () => {
  it('finds the entry and everything below it, nothing else', () => {
    expect(['a', 'b', 'c', 'd'].filter((id) => underOrSelf(id, 'a', PARENT))).toEqual(['a', 'b', 'c']);
    expect(['a', 'b', 'c', 'd'].filter((id) => underOrSelf(id, 'b', PARENT))).toEqual(['b', 'c']);
  });

  it('stops on a cycle in the data', () => {
    expect(underOrSelf('e', 'a', PARENT)).toBe(false);
  });
});
