// SlugNameEditor — the page's name, edited in place (owner: "linguistics 直接可编辑，下面有条线，右边
// 保存按钮，点了打一个一秒钟的 ✅"): an underlined field + a Save button. Save renames when the name
// changed (jumps to the new editor route), and always flashes a 1s ✓ so the click is acknowledged.
// Split out of PageEditor.tsx to keep that file under its line budget.

'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { useFieldError } from '@/components/admin/sections/field-error';
import { useMicrosites } from '@/lib/admin/use-microsites';
import { useToast } from '@/lib/ui/toast';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

export function SlugNameEditor({ slug }: { slug: string }) {
  const t = useTranslations('adminPages.microsites');
  const { renamePage } = useMicrosites();
  const run = useAction();
  const router = useRouter();
  const [raw, setRaw] = useState(slug);
  const [savedFlash, setSavedFlash] = useState(false);
  const toast = useToast();
  // A name already used by another page is said under the field, which takes focus.
  const nameErr = useFieldError('slug', 'microsite-name-input', raw);
  const save = useCallback(() => {
    const next = raw.trim();
    const changed = next !== '' && next !== slug;
    return changed
      ? run(nameErr.guard(async () => {
          await renamePage(slug, next);
          toast.success(t('renamed', { slug: next }));
          router.push(`/admin/edit/${next}`);
        }), { key: 'microsite-rename' })
      : flashSaved(setSavedFlash);
  }, [raw, slug, renamePage, run, router, t, toast, nameErr]);
  const pending = usePending();
  return (
    // On the page's columns: the name on four tracks, the save button starting on the next line
    // over, the ✓ after it.
    <div className="col-span-full grid grid-cols-subgrid items-baseline gap-y-2 mt-2">
      {/* A visible kicker names the field (htmlFor), not an aria-label nobody sees. */}
      <label htmlFor="microsite-name-field" className="col-span-full mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
        {t('pageNameLabel')}
      </label>
      {/* The field and its reason share the four tracks: the reason sits FieldReason's own 4px under it. */}
      <div className="col-span-4 min-w-0">
        <div className="flex items-baseline gap-3 min-w-0">
          <span className="font-serif text-title text-(--color-faint) shrink-0">{t('slugPrefix')}</span>
          <input
            id="microsite-name-field" value={raw} data-testid="microsite-name-input"
            onChange={(e) => setRaw(e.target.value)}
            autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done"
            onKeyDown={(e) => (e.key === 'Enter' ? void save() : undefined)}
            className="sm-field-input sm-field-lg flex-1 min-w-0"
          />
        </div>
        <FieldReason id={nameErr.reasonId} text={nameErr.reason} />
      </div>
      <div className="col-span-2 lg:col-span-1">
        <button type="button" {...pending.props(save)} data-testid="microsite-name-save" className="sm-pending sm-btn sm-btn-outline sm-btn-sm sm-hit">
          {t('saveName')}
        </button>
      </div>
      {/* Always mounted, so the live region announces the ✓ when its text appears. */}
      <span role="status" className="col-span-full lg:col-span-2 mono text-(--color-muted) text-meta">
        {savedFlash && <span data-testid="microsite-name-saved">{t('nameSaved')}</span>}
      </span>
    </div>
  );
}

// flashSaved — show the ✓ for ~1s after a Save, then clear it.
function flashSaved(set: (v: boolean) => void): void {
  set(true);
  setTimeout(() => set(false), 1000);
}
