// vault-import-state.ts —— derives the "last import" line on /admin/obsidian from the data (UX-62).
//
// Follows `source-state.ts`'s approach rather than inventing a new one: two
// sibling pages are saying the same kind of thing — "when did this last
// happen, and how did it go" — so they should sound the same
// ([[vocabulary-must-not-diverge]]).
//
// **Two states, not one**:
//   · never imported → `never imported`
//   · imported        → `last import · <date> · 31 new · 20 updated`
//
// "never imported" and "imported but zero changes" must stay distinguishable,
// so the sentinel is the server-supplied `never`, not a count of 0.
// The derivation lives here, not in the component: the presentation layer doesn't write if.

import { z } from 'zod';

export const VaultImportStateSchema = z.object({
  last_import_at: z.string().default(''),
  new: z.number().default(0),
  updated: z.number().default(0),
  skipped: z.number().default(0),
  // deleted —— how many were pruned that time (F-L-62). It's not the same
  // kind of number as the other three: new/updated/unchanged are all
  // reversible, pruning isn't — and this line used to only report the three reversible ones.
  deleted: z.number().default(0),
  never: z.boolean(),
});

export type VaultImportState = z.infer<typeof VaultImportStateSchema>;

// ImportKind —— which line the page shows: nothing yet (still loading), never imported, or the
// last import with what changed. The words live in i18n (adminCorpus.obsidian), the date in the
// page's locale (lib/ui/use-stamp).
//
// What changed that time states **skipped too**: an import where "nothing changed" and an import
// that never happened must be distinguishable to the owner. **deleted is always stated, even when
// it's 0** (F-L-62): pruning is the only irreversible one of these four numbers.
export type ImportKind = 'none' | 'never' | 'done';

export function importKind(s: VaultImportState | null): ImportKind {
  if (s === null) return 'none';
  return s.never ? 'never' : 'done';
}
