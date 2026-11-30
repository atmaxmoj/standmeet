// DataStoreRules —— a page store's rules on /admin/data: whether a new entry waits for the owner's
// review, how many entries the page may hold, and, per waiting entry, the approve action
// (S2, docs/design/scenario-s2-collaborative-writing.md). Default: no review, 500 entries.

'use client';

import { useEffect, useState } from 'react';

import { useTranslations } from 'next-intl';

import { useRequiredGate, type Required } from '@/components/admin/sections/focus-field';
import { Toggle } from '@/components/atoms/Toggle';
import type { MicrositeStoreHook, StoreDoc, StorePolicy } from '@/lib/admin/use-microsite-store';
import { useAction, useActionState } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

export function StoreRules({ slug, store }: { slug: string; store: MicrositeStoreHook }) {
  return store.policy === null ? null : <Rules slug={slug} store={store} policy={store.policy} />;
}

function Rules({ slug, store, policy }: {
  slug: string; store: MicrositeStoreHook; policy: StorePolicy;
}) {
  const t = useTranslations('adminPages.data');
  const run = useAction();
  return (
    <div className="sm-store-rules">
      <label>
        <span id={`data-review-${slug}-name`} className="font-serif text-small text-(--color-ink)">{t('review')}</span>
        <Toggle
          on={policy.review}
          testid={`data-review-${slug}`}
          labelledBy={`data-review-${slug}-name`}
          onToggle={() => run(() => store.setPolicy({ review: !policy.review }),
            { key: `store-review:${slug}`, success: t('policySaved') })}
        />
      </label>
      <LimitField slug={slug} store={store} max={policy.max_docs} />
    </div>
  );
}

function LimitField({ slug, store, max }: { slug: string; store: MicrositeStoreHook; max: number }) {
  const t = useTranslations('adminPages.data');
  const [run, busy] = useActionState();
  const saving = usePending(busy);
  const [value, setValue] = useState(String(max));
  useEffect(() => { setValue(String(max)); }, [max]);
  const n = Number(value);
  // Save stays pressable (MWG forms): a number that is not a whole count, or the limit already set,
  // is named on the line below and the field gets focus.
  const tr = useTranslations('adminIntegrations.required');
  const reasonId = `data-limit-reason-${slug}`;
  const { missing, gate } = useRequiredGate(reasonId);
  const testid = `data-limit-${slug}`;
  const save = () => void run(() => store.setPolicy({ max_docs: n }), { key: 'store-limit', success: t('policySaved') });
  return (
    <>
      <label>
        <span id={`${testid}-name`}>{t('limit')}</span>
        <input
          type="number" min={1} value={value} aria-labelledby={`${testid}-name`}
          data-testid={testid}
          onChange={(e) => setValue(e.target.value)}
        />
        <button
          type="button" className="sm-pending sm-btn sm-btn-outline sm-btn-sm"
          data-testid={`data-limit-save-${slug}`}
          {...saving.props(() => gate(limitChecks(n, max, testid, value), save))}
        >
          {t('limitSave')}
        </button>
      </label>
      <p id={reasonId} className="col-span-full mono text-meta text-(--color-accent)" data-testid={reasonId}>
        {missing && tr(missing.key)}
      </p>
    </>
  );
}

function limitChecks(n: number, max: number, testid: string, value: string): Required[] {
  return [
    { key: 'limitWhole', testid, value, failed: !Number.isInteger(n) || n < 1 },
    { key: 'limitSame', testid, value, failed: n === max },
  ];
}

// PendingMark —— shown on an entry that waits for review.
export function PendingMark() {
  const t = useTranslations('adminPages.data');
  return <span className="sm-pending-tag" data-testid="data-doc-pending">{t('pending')}</span>;
}

// ApproveButton —— publish one waiting entry.
export function ApproveButton({ doc, store }: { doc: StoreDoc; store: MicrositeStoreHook }) {
  const t = useTranslations('adminPages.data');
  const run = useAction();
  const pending = usePending();
  return (
    <button
      type="button" className="sm-pending sm-btn sm-btn-outline sm-btn-sm"
      data-testid={`data-doc-approve-${doc.id}`}
      {...pending.props(() => run(() => store.approveDoc(doc.collection, doc.id).then(store.reload),
        { key: `store-approve:${doc.id}`, success: t('approved') }))}
    >
      {t('approve')}
    </button>
  );
}
