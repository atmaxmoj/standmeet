// WikiRowForms — the two inline form subcomponents (edit / promote) inside a wiki row.
// Split out of WikiSection.tsx to stay under the 350-line max-lines limit.

'use client';

import { useTranslations } from 'next-intl';

import { CorpusAssetsPanel } from '@/components/admin/sections/corpus/CorpusAssetsPanel';
import { CorpusEntryForm, PromoteForm } from '@/components/admin/sections/corpus/CorpusEntryForm';
import { SEOEditor } from '@/components/admin/sections/corpus/SEOEditor';
import { useWikiDetail } from '@/lib/admin/use-corpus-detail';
import {
  type CorpusActionsHook,
  type CorpusEntryInput,
  type PromoteInput,
  type SEOUpdateInput,
} from '@/lib/admin/use-corpus-actions';
import { runWith, savedLine, useReachDraft } from '@/lib/admin/use-corpus-form';
import { useToast } from '@/lib/ui/toast';
import type { WikiSummary } from '@/lib/admin/use-wiki';

// `wiki-edit-loaded-${id}` is attached only to the branch that has ACTUALLY finished loading. It
// used to sit on the outer div, so it was present during the loading… state too — a marker that
// claims "loaded" but never tracked loading. A test waiting on it would act before the form rendered.
export function WikiEditForm({
  entry, actions, onDone, onSaved,
}: { entry: WikiSummary; actions: CorpusActionsHook; onDone: () => void; onSaved?: () => void }) {
  const tn = useTranslations('adminCorpus.notes');
  const tf = useTranslations('adminCorpus.form');
  const ta = useTranslations('adminCorpus.action');
  const tt = useTranslations('adminCorpus.toast');
  const ts = useTranslations('adminCorpus.savedLine');
  const toast = useToast();
  const detail = useWikiDetail(entry.id, actions);
  // One save for the whole form: "save the note" also saves a reach picked but not saved.
  const reach = useReachDraft();
  const onSubmit = (input: CorpusEntryInput) => void runWith(
    reach.withReach(
      (d) => saveWikiSEO(entry.id, actions, toast, d, ts),
      () => actions.updateWiki(entry.id, input),
    ),
    () => { toast.success(tt('wikiUpdated')); onSaved?.(); onDone(); },
  );
  return (
    // On a phone the open form replaces the row (grid-corpus.css, .sm-note-open), so the card's own
    // top rule is the only one: this slot's rule would stack over it with nothing between.
    <div className="mt-4 pt-4 border-t border-(--color-rule) max-md:mt-0 max-md:pt-0 max-md:border-t-0" data-testid={`wiki-edit-${entry.id}-slot`}>
      {detail ? (
        // The note and "who can read" side by side (grid-corpus.css, .sm-note-edit).
        // "Who can read" comes first in the DOM, so Tab order matches the phone's visual order; on
        // wide screens grid-corpus.css places it in the right column.
        <div data-testid={`wiki-edit-loaded-${entry.id}`} className="sm-note-edit">
          <div className="sm-note-edit-grid">
          <div className="sm-note-edit-reach">
          <SEOEditor
            testidPrefix={`wiki-${entry.id}`}
            initial={{ excerpt: detail.excerpt, published: detail.published }}
            busy={actions.pending}
            onSave={(input: SEOUpdateInput) => saveWikiSEO(entry.id, actions, toast, input, ts)}
            onDraft={reach.setDraft}
          />
          </div>
          <div className="sm-note-edit-form">
          <CorpusEntryForm
            initial={{
              title: detail.title,
              body: detail.body,
              tags: detail.tags,
              // seed the real value: the form now SENDS show_as_source, so seeding it wrong would
              // flip the note's citation on save (the Go request decodes a missing field as false).
              show_as_source: detail.show_as_source,
              cover_image_asset_id: detail.cover_image_asset_id,
              cover_headline: detail.cover_headline,
              cover_hue: detail.cover_hue,
            }}
            busy={actions.pending} failure={actions.failure}
            // "save entry" instead of "save": this screen also has a PUBLIC LANDING card
            // below with its OWN submit. When both just said "save", after filling the
            // bottom half an owner would naturally click this more prominent button above,
            // which doesn't cover that half (UX-60).
            heading={tf('entryHeading')}
            submitLabel={ta('saveEntry')}
            testidPrefix={`wiki-edit-form-${entry.id}`}
            onSubmit={onSubmit}
            onCancel={onDone}
            renderAssets={(api) => (
              <CorpusAssetsPanel
                genre="wiki"
                entryID={entry.id}
                testidPrefix={`wiki-edit-form-${entry.id}`}
                insertIntoBody={api.insertIntoBody}
                dropFromBody={api.dropFromBody}
                onSetCover={api.setCover}
                coverAssetID={api.coverAssetID}
              />
            )}
          />
          </div>
          </div>
        </div>
      ) : (
        <p className="mono text-meta text-(--color-muted)">{tn('opening')}</p>
      )}
    </div>
  );
}

// saveWikiSEO — save + REPORT what this action actually did.
//
// Unpublishing a pinned note also drops it from the homepage sections (the other side of
// the invariant). One owner click does two things, but the old version only replied "Wiki
// saved" — next time they open the landing page they'd find an empty section with no clue
// when it disappeared (F-L-31). The backend always sent the receipt; the client discarded it.
async function saveWikiSEO(
  id: string,
  actions: CorpusActionsHook,
  toast: { success: (m: string) => void },
  input: SEOUpdateInput,
  ts: (key: string, values?: Record<string, string>) => string,
): Promise<boolean> {
  const res = await actions.updateWikiSEO(id, input);
  res && toast.success(savedLine(res.unpinned_sections, ts));
  return res !== null;
}

export function WikiPromoteRow({
  entry, actions, onDone,
}: { entry: WikiSummary; actions: CorpusActionsHook; onDone: () => void }) {
  const toast = useToast();
  const tt = useTranslations('adminCorpus.toast');
  const onSubmit = (input: PromoteInput) => void runWith(
    () => actions.promoteWiki(entry.id, input),
    () => { toast.success(tt('promotedToOutput')); onDone(); },
  );
  return (
    <div className="mt-4 pt-4 border-t border-(--color-rule)">
      <PromoteForm
        busy={actions.pending} failure={actions.failure}
        defaultTitle={entry.title}
        testidPrefix={`wiki-promote-form-${entry.id}`}
        onSubmit={onSubmit}
        onCancel={onDone}
      />
    </div>
  );
}
