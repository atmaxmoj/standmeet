// MicrositeAccessCell —— the pages table's "access" column: who may open a page. The "open
// without an access code" switch, then bring-your-own-key. Each switch carries its meaning as
// visible text beside it, not only in a tooltip.

'use client';

import { useTranslations } from 'next-intl';

import { Toggle } from '@/components/atoms/Toggle';
import { useMicrosites, type MicrositeSummary } from '@/lib/admin/use-microsites';
import { useAction } from '@/lib/ui/use-action';

// P-switch: the name on the left, serif ink (the words are lowercase in the catalog); the switch
// follows it.
const SWITCH_NAME = 'font-serif text-small text-(--color-ink)';

// Two columns, name then switch: each label is `contents`, so the two switches share one left edge.
export function AccessCell({ page }: { page: MicrositeSummary }) {
  return (
    <div className="mono text-meta grid grid-cols-[auto_auto] justify-start items-center gap-x-2 gap-y-2">
      <OpenWithoutCodeSwitch page={page} />
      <ByoaiToggle page={page} />
    </div>
  );
}

function OpenWithoutCodeSwitch({ page }: { page: MicrositeSummary }) {
  const t = useTranslations('adminPages.microsites');
  const { setOpenWithoutCode } = useMicrosites();
  const run = useAction();
  const open = page.open_without_code === true;
  return (
    <label className="contents">
      <span id={`microsite-without-code-${page.slug}-name`} className={SWITCH_NAME}>{t('openWithoutCode')}</span>
      <Toggle
        on={open}
        testid={`microsite-without-code-${page.slug}`}
        labelledBy={`microsite-without-code-${page.slug}-name`}
        onToggle={() => run(() => setOpenWithoutCode(page.slug, !open), {
          key: `open-without-code:${page.slug}`,
          success: t(open ? 'openToastOff' : 'openToastOn', { slug: page.slug }),
        })}
      />
    </label>
  );
}

// ByoaiToggle —— whether this page allows visitors to bring their own key.
//
// **Voided the moment a code is attached**: the code decides admission, this page's
// own toggle no longer has the final say ("pages give a code a rendering"). So when
// a code is attached, the control isn't hidden — it plainly states it's been
// overridden; hiding it would let the owner think their last setting still applies.
function ByoaiToggle({ page }: { page: MicrositeSummary }) {
  const bound = (page.bound_codes ?? []).length > 0;
  return bound ? <ByoaiVoid slug={page.slug} /> : <ByoaiButton page={page} />;
}

function ByoaiVoid({ slug }: { slug: string }) {
  const t = useTranslations('adminPages.microsites');
  return (
    <div className="col-span-2 text-(--color-faint)" data-testid={`microsite-byoai-void-${slug}`}>
      {t('byoaiVoid')}
    </div>
  );
}

// An iOS-style toggle switch (track + sliding knob), not a text pill: the owner asked for "那种能点
// 的 iPhone 的" switch. Its accessible name is one fixed sentence (byoaiOn), shown beside it too;
// aria-checked carries on/off, so the name never repeats the state.
function ByoaiButton({ page }: { page: MicrositeSummary }) {
  const t = useTranslations('adminPages.microsites');
  const { setByoai } = useMicrosites();
  const run = useAction();
  const allow = page.allow_byoai === true;
  return (
    <label className="contents">
      <span id={`microsite-byoai-${page.slug}-name`} className={SWITCH_NAME}>{t('byoaiOn')}</span>
      <Toggle
        on={allow}
        testid={`microsite-byoai-${page.slug}`}
        labelledBy={`microsite-byoai-${page.slug}-name`}
        onToggle={() => run(() => setByoai(page.slug, !allow), {
          key: `byoai:${page.slug}`,
          success: t(allow ? 'byoaiToastOff' : 'byoaiToastOn', { slug: page.slug }),
        })}
      />
    </label>
  );
}
