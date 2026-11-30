// ObsidianSection —— /admin/obsidian. The real, working import/export lives in the shared
// ObsidianBar (a vault-folder picker → POST /obsidian/import, and export → GET /obsidian/export) —
// the same component the writings section uses. This page used to be a dead mockup (a fake vault
// path + hardcoded stats + two buttons with no onClick); it now renders the real actions (F-L-1).
// No live sync / file watcher by design — two manual actions.

'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { SectionHeader } from '@/components/admin/SectionHeader';
import { ObsidianBar } from '@/components/admin/sections/writings/ObsidianBar';
import { useVaultImportState } from '@/lib/admin/use-obsidian';
import { importKind, type ImportKind, type VaultImportState } from '@/lib/admin/vault-import-state';
import { useStamp } from '@/lib/ui/use-stamp';

export function ObsidianSection() {
  const t = useTranslations('adminCorpus.obsidian');
  const tk = useTranslations('adminCorpus.kicker');
  // reloadKey —— re-fetches the receipt after an import completes: what's shown on
  // screen must come from **a fact that's actually been persisted**.
  const [reloadKey, setReloadKey] = useState(0);
  const importState = useVaultImportState(reloadKey);
  // The root div is the section's subgrid (columns 3–12). The two paragraphs and the import block
  // keep a seven-track measure, all starting on the first column line.
  return (
    <div>
      <SectionHeader
        kicker={tk('obsidian')}
        slug="obsidian"
        action={
          <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
            {t('manualMode')}
          </span>
        }
      />
      {/* This explanation used to be **inside** the card, 10px mono, the faintest
          gray, wrapped again inside a 42em box — while the most important line on
          the whole page was buried in there: *"No live sync / file watcher — two
          manual actions."* That's the product actively saying what it doesn't do,
          and it's the owner's only basis for deciding whether to wait for auto-sync
          — it shouldn't be the smallest text on the page (the second half of
          UX-63). The neighboring /admin/sources page describes the same kind of
          thing with serif body text (`reading text-[14.5px]`) — two sibling pages
          talking about the same kind of thing should sound alike. This copies that
          page's approach rather than inventing a new one. */}
      <p className="font-serif text-body text-(--color-muted) mb-2 lg:col-span-7"
        data-testid="obsidian-intro">
        {t('help')}
      </p>
      {/* "No live sync" gets its own line, in ink color: it's the sentence most
          worth reading on this page, not a tail-end of the explanation. */}
      <p className="font-serif text-body text-(--color-ink) mb-6 lg:col-span-7"
        data-testid="obsidian-no-sync">
        {t('noSync')}
      </p>
      {/* No box: a hairline above. A box's padding would start its words off the column line. */}
      <div className="border-t border-(--color-rule) pt-4 lg:col-span-7">
        <div className="sm-smallcaps mb-3">{t('importExport')}</div>
        <ObsidianBar onImported={() => setReloadKey((k) => k + 1)} />
        {/* UX-62: **did this thing ever happen**. This screen used to have no past
            tense at all — an instance carrying 1028 notes looked identical to an
            empty one, and the count from an import vanished the moment the refresh
            happened. Copy follows the /admin/sources family
            (`never fetched` / `last · <date>`), not a new invention. */}
        <p className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) mt-3"
          data-testid="obsidian-last-import">
          <ImportLine s={importState} />
        </p>
      </div>
    </div>
  );
}

function ImportLine({ s }: { s: VaultImportState | null }) {
  const t = useTranslations('adminCorpus.obsidian');
  const { day } = useStamp();
  const line: Record<ImportKind, () => string> = {
    none: () => '',
    never: () => t('neverImported'),
    done: () => t('lastImport', {
      date: day(s!.last_import_at), new: s!.new, updated: s!.updated, deleted: s!.deleted, skipped: s!.skipped,
    }),
  };
  return line[importKind(s)]();
}
