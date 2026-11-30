// CorpusAssetsPanel —— the assets section for one corpus entry: pick a file and
// upload it, see what's already attached, insert into body, set as cover, remove.
//
// This is the owner's only way to touch assets from the panel. Before this
// existed, "every genre can carry assets" was done on the backend, rendered on
// the visitor page, and green in e2e — while the owner had zero entry point in
// the UI. A block only an AI can invoke is, to whoever's on the panel,
// as good as nonexistent.
//
// Every row states **filename + real byte count**: after uploading, those are
// the only two things the owner can check "is what went up the file I picked".
// A bare "uploaded" is not a receipt.

'use client';

import { useId, useRef, useState, type RefObject } from 'react';

import { useTranslations } from 'next-intl';

import { FilePicker } from '@/components/admin/atoms/FilePicker';
import { LoadMore } from '@/components/admin/LoadMore';
import { PickerSearchField } from '@/components/admin/PickerSearchField';
import { SelectField } from '@/components/atoms/SelectField';
import {
  clearFileInput, formatBytes, useCorpusAssets,
  type CorpusAsset, type CorpusAssetsHook,
} from '@/lib/admin/use-corpus-assets';
import { useAssets, type PoolAsset } from '@/lib/admin/use-assets';
import { errorKey, ShownError } from '@/lib/ui/error-text';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useReportError } from '@/lib/ui/use-report-error';

// AssetLike —— the minimal shape assetMarkdown needs. Both a note's own CorpusAsset and a global
// PoolAsset satisfy it, so the "insert" path is the same whether the asset is on this entry or
// reused from the pool.
interface AssetLike { asset_id: string; original_filename: string; kind: string }

export interface CorpusAssetsPanelProps {
  genre: string;
  entryID: string;
  testidPrefix: string;
  // insertIntoBody —— write a `standmeet-asset:<id>` reference into the body.
  // Body state lives on the form side, so this just sends out a string and
  // never touches body itself.
  insertIntoBody: (markdown: string) => void;
  // dropFromBody —— when an asset is removed, also remove its reference from
  // the body (F-L-50). **Pairs with insertIntoBody**: whatever can be inserted
  // into the body must also be retractable from it, otherwise "delete" only
  // deletes half, and the remaining half is visible only to visitors.
  dropFromBody: (assetID: string) => void;
  // The cover is **form state**, not a request fired from here — a standalone
  // PATCH would wipe out the body.
  onSetCover: (assetID: string) => void;
  coverAssetID: string;
}

export function CorpusAssetsPanel(props: CorpusAssetsPanelProps) {
  const t = useTranslations('adminCorpus.assets');
  const media = useCorpusAssets(props.genre, props.entryID);
  return (
    <div
      className="space-y-2 border-t border-(--color-rule) pt-3"
      data-testid={`${props.testidPrefix}-assets`}
    >
      <span className="mono text-meta tracking-[0.18em] uppercase text-(--color-muted) block">
        {t('heading')}
      </span>
      <UploadRow media={media} testid={props.testidPrefix} />
      {media.assets.length === 0 ? (
        <p className="mono text-meta text-(--color-faint)" data-testid={`${props.testidPrefix}-assets-empty`}>
          {t('empty')}
        </p>
      ) : (
        <ul className="space-y-1">
          {media.assets.map((a) => (
            <AssetRow
              key={a.asset_id} asset={a} media={media} props={props}
              isCover={props.coverAssetID === a.asset_id}
            />
          ))}
        </ul>
      )}
      <PoolReuse
        onThisEntry={media.assets.map((a) => a.asset_id)}
        insertIntoBody={props.insertIntoBody}
        testid={props.testidPrefix}
      />
    </div>
  );
}

// PoolReuse —— cite an asset the owner uploaded ELSEWHERE (the global pool), for reuse. Inserting
// one writes standmeet-asset:<id> into the body exactly like an own-entry insert; on save the
// reference recompute picks it up, so the same pool asset can back many entries. Collapsed by
// default — the pool is only fetched once opened.
function PoolReuse(
  { onThisEntry, insertIntoBody, testid }: {
    onThisEntry: readonly string[];
    insertIntoBody: (markdown: string) => void;
    testid: string;
  },
) {
  const t = useTranslations('adminCorpus.assets');
  const [open, setOpen] = useState(false);
  return (
    <div className="pt-1">
      <button
        type="button"
        data-testid={`${testid}-reuse-toggle`}
        onClick={() => { setOpen((v) => !v); }}
        aria-expanded={open}
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.12em] text-(--color-faint) hover:text-(--color-ink)"
      >
        {/* A fixed name; aria-expanded carries open/closed, and sm-g-more draws ▸ / ▾ from it. */}
        <span className="sm-g-more">{t('reuseToggle')}</span>
      </button>
      {open ? (
        <PoolList onThisEntry={onThisEntry} insertIntoBody={insertIntoBody} testid={testid} />
      ) : null}
    </div>
  );
}

// PoolList —— the pool, searchable, each asset one "insert" away (`${testid}-pool-insert-<id>`).
// The posts composer reuses it: a post cites pool images only.
export function PoolList(
  { onThisEntry, insertIntoBody, testid }: {
    onThisEntry: readonly string[];
    insertIntoBody: (markdown: string) => void;
    testid: string;
  },
) {
  const ta = useTranslations('adminPages.assets');
  // The pool pages: a search narrows it on the server, load more brings older assets.
  const pool = useAssets();
  const others = pool.assets.filter((a) => !onThisEntry.includes(a.asset_id));
  return (
    <>
      <PickerSearchField
        value={pool.query} onChange={pool.setQuery} testid={`${testid}-pool-search`}
        placeholder={ta('searchPlaceholder')}
      />
      <PoolRows others={others} insertIntoBody={insertIntoBody} testid={testid} />
      <LoadMore page={pool.page} testid={`${testid}-pool-load-more`} />
    </>
  );
}

function PoolRows(
  { others, insertIntoBody, testid }: {
    others: readonly PoolAsset[];
    insertIntoBody: (markdown: string) => void;
    testid: string;
  },
) {
  const t = useTranslations('adminCorpus.assets');
  return others.length === 0 ? (
    <p className="mono text-meta text-(--color-faint) mt-1" data-testid={`${testid}-pool-empty`}>
      {t('poolEmpty')}
    </p>
  ) : (
    <ul className="space-y-1 mt-1" data-testid={`${testid}-pool-list`}>
      {others.map((a) => <PoolRow key={a.asset_id} asset={a} insertIntoBody={insertIntoBody} testid={testid} />)}
    </ul>
  );
}

function PoolRow(
  { asset, insertIntoBody, testid }: {
    asset: PoolAsset;
    insertIntoBody: (markdown: string) => void;
    testid: string;
  },
) {
  const t = useTranslations('adminCorpus.assets');
  return (
    <li className="sm-corpus-run-wide mono text-meta">
      <span className="text-(--color-ink) inline-block truncate max-w-64">{asset.original_filename}</span>
      <span className="text-(--color-faint)">{asset.kind}</span>
      <RowBtn
        label={t('insert')}
        testid={`${testid}-pool-insert-${asset.asset_id}`}
        onClick={() => { insertIntoBody(assetMarkdown(asset)); }}
      />
    </li>
  );
}

// asFileRefusal —— the media guard refuses a file with no machine code (wrong type, contents that
// do not match the type), which the generic map can only call "refused". Here the only thing the
// press sent is the file, so the refusal is about the file: say what a file must be.
function asFileRefusal(e: unknown, text: string): unknown {
  return errorKey(e) === 'refused' ? new ShownError(text) : e;
}

function UploadRow({ media, testid }: { media: CorpusAssetsHook; testid: string }) {
  const t = useTranslations('adminCorpus.assets');
  const [kind, setKind] = useState('image');
  const inputRef = useRef<HTMLInputElement>(null);
  const report = useReportError();
  const kindID = useId();
  const tf = useTranslations('adminCorpus.formCheck');
  const onPick = (file: File | undefined) => {
    void media.uploadPicked(file, kind)
      .catch((e: unknown) => { report(asFileRefusal(e, t('fileRefused'))); })
      .finally(() => { clearFileInput(inputRef.current); });
  };
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      {/* A visible label names the choice; the selected option alone is not a name. */}
      <label htmlFor={kindID} className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) shrink-0">{tf('assetKind')}</label>
      <SelectField
        id={kindID}
        value={kind}
        onChange={(e) => setKind(e.target.value)}
        testid={`${testid}-asset-kind`}
        className="shrink-0"
        mono
      >
        <option value="image">{t('kindImage')}</option>
        <option value="attachment">{t('kindAttachment')}</option>
      </SelectField>
      <FilePicker
        label={t('choose')}
        kind="outline"
        testid={`${testid}-asset-input`}
        busy={media.busy}
        inputRef={inputRef}
        onPick={(files) => onPick(files?.[0])}
      />
    </div>
  );
}

function AssetRow(
  { asset, media, props, isCover }: {
    asset: CorpusAsset;
    media: CorpusAssetsHook;
    props: CorpusAssetsPanelProps;
    isCover: boolean;
  },
) {
  const t = useTranslations('adminCorpus.assets');
  const report = useReportError();
  // The row leaves on success: focus goes to the next row's remove, never <body>.
  const away = useFocusAfterRemove();
  return (
    <li
      className="sm-corpus-run-wide mono text-meta" data-row={`${props.testidPrefix}-asset`}
      data-testid={`${props.testidPrefix}-asset-row-${asset.asset_id}`}
    >
      <span className="text-(--color-ink) inline-block truncate max-w-64">{asset.original_filename}</span>
      <span className="text-(--color-faint)">{formatBytes(asset.size_bytes)}</span>
      <span className="text-(--color-faint)">{asset.kind}</span>
      {/* Fixed actions first (remove, insert); the image-only cover toggle and the cover marker
          come last, so they never shift the fixed ones. */}
      <RowBtn
        danger
        removeRef={away.ref}
        label={t('remove')}
        testid={`${props.testidPrefix}-asset-remove-${asset.asset_id}`}
        onClick={() => {
          away.arm();
          void media.remove(asset.asset_id)
            // Only touch the body once the delete actually succeeds: if the request
            // fails, the body must stay untouched (otherwise the owner could save a
            // draft that's out of sync with the server).
            .then(() => { props.dropFromBody(asset.asset_id); })
            .catch((e: unknown) => { report(e); });
        }}
      />
      <BodyBoundBtns asset={asset} props={props} isCover={isCover} />
      {/* This marker has its own testid: another button's label in this row also
          contains "cover", so an assertion that finds it by text would still pass
          after the cover is unset ([[assertion-that-cannot-fail]]). */}
      {isCover ? (
        <span
          className="text-(--color-accent)"
          data-testid={`${props.testidPrefix}-asset-is-cover-${asset.asset_id}`}
        >
          {t('isCover')}
        </span>
      ) : null}
    </li>
  );
}

// BodyBoundBtns —— the two actions that **mutate body / form state**.
//
// The cover button is a **toggle**: its words stay "use as cover" and aria-pressed carries the
// state; pressed again while it is the cover, it sends an empty string. It used to be one-directional
// ("set as cover") only — once set, the only way to undo it was deleting the
// whole asset (same family as F-L-38(a)).
function BodyBoundBtns(
  { asset, props, isCover }: {
    asset: CorpusAsset; props: CorpusAssetsPanelProps; isCover: boolean;
  },
) {
  const t = useTranslations('adminCorpus.assets');
  return (
    <>
      <RowBtn
        label={t('insert')}
        testid={`${props.testidPrefix}-asset-insert-${asset.asset_id}`}
        onClick={() => { props.insertIntoBody(assetMarkdown(asset)); }}
      />
      {/* The cover toggle is **image-only** (F-L-58). Hero is a picture, and a PDF
          can't stand in for one — yet clicking it on a real instance used to be
          accepted anyway: a vermillion `cover` badge appeared on the row, the
          button flipped to `stop using as cover`, and COVER LINE (overlaying a
          title line onto a PDF) followed right after, with no pushback at all.
          The check here uses **the same condition** as `assetMarkdown` below
          (`kind === 'image'`) — the two buttons on one screen each judging it
          separately is exactly why this was missed in the first place. */}
      {asset.kind === 'image' ? (
        // One toggle: the words stay "use as cover"; aria-pressed says whether it is the cover now.
        <RowBtn
          label={t('setCover')}
          pressed={isCover}
          testid={`${props.testidPrefix}-asset-cover-${asset.asset_id}`}
          onClick={() => { props.onSetCover(isCover ? '' : asset.asset_id); }}
        />
      ) : null}
    </>
  );
}

// assetMarkdown —— images insert as an image, attachments insert as a link.
// What's stored in the body is a **stable asset URI**, not a presigned URL —
// the latter expires, and writing it into the body would leave a link that
// eventually stops working.
function assetMarkdown(a: AssetLike): string {
  const uri = `standmeet-asset:${a.asset_id}`;
  const label = a.original_filename;
  return a.kind === 'image' ? `![${label}](${uri})` : `[${label}](${uri})`;
}

// Accent hover only for the destructive row action (remove).
const ROW_BTN_HOVER: Record<string, string> = {
  true: 'hover:text-(--color-accent)',
  false: 'hover:text-(--color-ink) hover:underline underline-offset-4',
};

function RowBtn(
  { label, testid, onClick, danger = false, pressed, removeRef }: {
    label: string; testid: string; onClick: () => void; danger?: boolean; pressed?: boolean;
    // removeRef —— the row's remove: it carries data-remove so focus can move to the next row's.
    removeRef?: RefObject<HTMLButtonElement | null>;
  },
) {
  return (
    <button
      type="button" ref={removeRef} data-remove={removeRef && ''}
      onClick={onClick}
      aria-pressed={pressed}
      data-testid={testid}
      className={`sm-hit inline-flex items-center mono text-meta tracking-[0.12em] text-(--color-faint) ${ROW_BTN_HOVER[String(danger)]}`}
    >
      {label}
    </button>
  );
}
