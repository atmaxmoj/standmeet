// danger-action —— the **single** shared style for destructive inline actions (delete / discard),
// and the undo that follows a delete into the trash.
//
// UX-32: on the raw row, the hover state of all three actions (promote / edit / delete)
// converged on the same `--color-accent` (measured as `rgb(181, 57, 28)` in every case), so
// "promote to wiki", "edit", and "permanently delete" gave identical feedback the instant the
// mouse settled — and hover is the last chance to tell them apart before a click. The resting
// state was worse: delete used `--color-faint`, the palest of the three, so the least reversible
// action was the least visible at rest, and unrecognizable on hover.
//
// Two design decisions live here — don't let them scatter again:
//   - Resting state uses `--color-muted`, not `--color-faint` — a destructive action should be
//     **plain**, not **hidden**. Hidden plus indistinguishable-on-hover from a safe action is the
//     worst combination: by the time you notice it, you're already hovering over it.
//   - Hover state turns vermillion + underline. The accent means four things only: the screen's
//     one primary action, errors, destructive actions, and the selected state. A delete is
//     destructive, so it earns the accent at the moment of commitment (hover, or its confirm) —
//     and never at rest, where a row of red "delete"s would shout over the content.
//
// Pull any new delete/discard/revoke action from here, so the next one doesn't grow up looking safe.
// A delete that goes to the trash uses useTrashUndo (no confirm). A delete that cannot be undone
// asks first: DangerConfirm (components/admin/sections/corpus/DangerConfirm.tsx).

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { useTrash } from '@/lib/admin/use-trash';
import { useErrorText } from '@/lib/ui/error-text';
import { useToast } from '@/lib/ui/toast';

// `sm-hit` makes the target 44px tall on a touch screen and keeps it as wide as its word (P-touch).
export const DANGER_ACTION_CLASS =
  'sm-hit inline-flex items-center whitespace-nowrap mono text-meta tracking-[0.12em] uppercase text-(--color-muted) '
  + 'hover:text-(--color-accent) hover:underline underline-offset-2 disabled:opacity-40';

// usePendingRun —— one row action's own pending state: `busy` is true while its request runs (the
// button shows aria-busy + sm-pending), and a second press while busy does nothing. Per button, not
// the hook-wide `pending`, which would mark every row's delete at once.
export function usePendingRun(): { busy: boolean; run: (action: () => Promise<void>) => void } {
  const [busy, setBusy] = useState(false);
  const run = (action: () => Promise<void>): void => {
    if (busy) return;
    setBusy(true);
    void action().finally(() => setBusy(false));
  };
  return { busy, run };
}

// useTrashUndo —— a corpus delete (raw / wiki / output / post) goes to the trash, so it does not ask
// "are you sure?" first. It says what happened and offers the restore right there; the Trash
// section keeps the same restore for later. Call it with the success text and the deleted entry id.
export function useTrashUndo(): (text: string, id: string) => void {
  const toast = useToast();
  const { restore } = useTrash();
  const t = useTranslations('adminCorpus.trash');
  const errText = useErrorText();
  return (text, id) => toast.success(text, {
    label: t('restore'),
    onClick: () => {
      restore(id).catch((e: unknown) => toast.error(errText(e)));
    },
  });
}
