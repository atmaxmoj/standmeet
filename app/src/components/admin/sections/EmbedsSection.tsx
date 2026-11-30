// EmbedsSection —— /admin/embeds. Owner exposes a given code as a
// <standmeet-chat> widget on someone else's website, with an origin allowlist
// (embed plan 2026-09-01).
//
// Its neighbors are codes / microsites (all in the access group): an embed
// attaching a code and a microsite attaching a code are two shapes of the same
// idea. Writes happen **in admin** (unlike microsites, which is MCP-only) — because
// the allowlist is a security boundary, and the owner needs to manage it all in one
// place where every embed is visible.

'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { Btn } from '@/components/admin/atoms/Btn';
import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { ListPane } from '@/components/admin/ListPane';
import { EmbedCreateModal } from '@/components/admin/modals/EmbedCreateModal';
import { EmbedPanel } from '@/components/admin/sections/api/EmbedPanel';
import { HookSecretReveal, RevealSlot } from '@/components/admin/sections/embeds/EmbedReveals';
import { LoadMore } from '@/components/admin/LoadMore';
import { navMessageKey } from '@/lib/admin/nav';
import {
  useEmbeds,
  type CreatedEmbed, type EmbedFormValues, type EmbedsHook, type EmbedView,
} from '@/lib/admin/use-embeds';
import { useAction } from '@/lib/ui/use-action';
import { useReportError } from '@/lib/ui/use-report-error';
import { useEffectErrorToast, useToast } from '@/lib/ui/toast';
import { useStamp } from '@/lib/ui/use-stamp';

export function EmbedsSection() {
  const t = useTranslations('adminAccess.embeds');
  const hook = useEmbeds();
  const [editing, setEditing] = useState<EmbedView | null>(null);
  const [creating, setCreating] = useState(false);
  // revealed —— an embed just created (carrying its one-time private key). Setting
  // it pops up the full snippet for the owner to copy.
  const [revealed, setRevealed] = useState<CreatedEmbed | null>(null);
  // hookSecret —— an edit just attached an update hook: its signing secret, shown once.
  const [hookSecret, setHookSecret] = useState('');
  useEffectErrorToast(hook.error);
  const openEdit = useCallback((e: EmbedView) => { setCreating(false); setEditing(e); }, []);
  const closeModal = useCallback(() => { setCreating(false); setEditing(null); }, []);
  // One root element: the shell makes it a subgrid of the window's columns 3–12.
  return (
    <div>
      <SectionHeader
        kicker={t('kicker')}
        slug="embeds"
        action={<NewEmbedBtn open={() => setCreating(true)} />}
      />
      {/* Two panels, 48 apart (sg-stack): the embeds list, then the public chat with no code. This
          section is the only home for putting the chat on another site (connect Claude only links
          here). */}
      <div className="sg-stack">
        {/* sg-panel: a bare subgrid here sits below the depth `.sm-admin-grid > * > *` reaches, so
            its parts got one track each; sg-panel spans each part across the tracks. */}
        <div className="sg-panel">
          <Intro />
          <EmbedsBody hook={hook} onEdit={openEdit} />
        </div>
        <EmbedPanel />
      </div>
      <ModalSlot
        open={creating || editing !== null}
        existing={editing}
        hook={hook}
        onClose={closeModal}
        onRevealed={setRevealed}
        onHookSecret={setHookSecret}
      />
      <RevealSlot embed={revealed} onClose={() => setRevealed(null)} />
      <HookSecretReveal secret={hookSecret} onClose={() => setHookSecret('')} />
    </div>
  );
}

function NewEmbedBtn({ open }: { open: () => void }) {
  const t = useTranslations('adminAccess.embeds');
  return <Btn kind="solid" onClick={() => open()}>{t('new')}</Btn>;
}

function Intro() {
  const t = useTranslations('adminAccess.embedsView');
  return (
    <p className="font-serif text-body text-(--color-muted) sg-7">
      {t('intro')}
    </p>
  );
}

function EmbedsBody({ hook, onEdit }: { hook: EmbedsHook; onEdit: (e: EmbedView) => void }) {
  return (
    <ListPane status={hook.status} count={hook.embeds.length} empty={<EmptyState />}>
      <EmbedTable rows={hook.embeds} onEdit={onEdit} />
      <LoadMore page={hook.page} testid="embeds-load-more" />
    </ListPane>
  );
}

function EmptyState() {
  const t = useTranslations('adminAccess.embedsView');
  return (
    <p className="font-serif text-body italic text-(--color-muted) sg-7" data-testid="embed-list">{t('empty')}</p>
  );
}

function EmbedTable({
  rows, onEdit,
}: { rows: readonly EmbedView[]; onEdit: (e: EmbedView) => void }) {
  const nav = useTranslations('adminNav');
  return (
    // The table lays its cells on the page's columns: table → row → cell are each a subgrid, so a
    // column of the table is whole tracks of the window grid (embed 3 · code 2 · where 3 ·
    // actions 2). Below `lg` a row's cells stack and the head hides.
    <div
      data-testid="embed-list"
      className="grid grid-cols-subgrid border-t border-(--color-rule)"
    >
      <table className={ROW}>
        <caption className="sr-only">{nav(navMessageKey('embeds'))}</caption>
        <TableHead />
        <tbody className="contents">
          {rows.map((e) => <EmbedRows key={e.id} embed={e} onEdit={onEdit} />)}
        </tbody>
      </table>
    </div>
  );
}

// Four columns: the embed (3) · the code it uses, with its state (2) · where it may appear (3) ·
// actions (2).
function TableHead() {
  const t = useTranslations('adminAccess.embedsView.columns');
  return (
    <thead className="contents max-lg:hidden mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">
      <tr className={`${ROW} border-b border-(--color-rule)`}>
        <Th text={t('embed')} span="lg:col-span-3" />
        <Th text={t('code')} span="lg:col-span-2" />
        <Th text={t('where')} span="lg:col-span-3" />
        <Th text={t('actions')} span="lg:col-span-2" />
      </tr>
    </thead>
  );
}

// ROW / CELL — a row passes the page's columns down; a cell has no side padding, so its words start
// on its column line.
const ROW = 'col-span-full grid grid-cols-subgrid';
const CELL = 'py-3 col-span-full';

function Th({ text, span }: { text: string; span: string }) {
  return (
    <th scope="col" className={`text-left py-2 font-normal col-span-full ${span}`}>{text}</th>
  );
}

// CellLabel —— below `lg` the head row hides and a row's cells stack, so each cell names its own
// column (MWG responsive-table: stacked cells keep their header).
function CellLabel({ col }: { col: 'embed' | 'code' | 'where' | 'actions' }) {
  const t = useTranslations('adminAccess.embedsView.columns');
  return (
    <span className="lg:hidden basis-full mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
      {t(col)}
    </span>
  );
}

// EmbedRows —— two rows per embed: one metadata + actions row, one for **the code
// snippet pasted into the website**. The snippet belongs to the same embed, so it
// doesn't get its own drawer: the owner can copy it right away once it's created.
function EmbedRows({ embed, onEdit }: { embed: EmbedView; onEdit: (e: EmbedView) => void }) {
  return (
    <>
      <MetaRow embed={embed} code={embed.code} onEdit={onEdit} />
      <SnippetRow embed={embed} />
    </>
  );
}

function MetaRow({
  embed, code, onEdit,
}: { embed: EmbedView; code: string; onEdit: (e: EmbedView) => void }) {
  return (
    <tr
      data-row="embed"data-testid={`embed-row-${embed.id}`}
      className={`${ROW} lg:items-start`}
    >
      <LabelCell embed={embed} />
      <CodeCell code={code} onEdit={() => onEdit(embed)} />
      <OriginsCell origins={embed.allowed_origins} onEdit={() => onEdit(embed)} />
      <ActionsCell embed={embed} onEdit={onEdit} />
    </tr>
  );
}

// embedName —— what a row is called in an accessible name: its label, else its code.
function embedName(embed: EmbedView): string {
  return embed.label !== '' ? embed.label : embed.code;
}

const WHY = 'font-serif text-small text-(--color-muted)';
const FIX = 'sm-hit inline-flex items-center self-start mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2';

// LabelCell —— the owner's name for it, then how the site keeps up and when it was made.
function LabelCell({ embed }: { embed: EmbedView }) {
  const t = useTranslations('adminAccess.embedsView');
  const stamp = useStamp();
  return (
    <td className={`${CELL} lg:col-span-3 flex flex-col gap-1`}>
      <CellLabel col="embed" />
      <span className="font-serif text-body text-(--color-ink)">
        {embed.label !== '' ? embed.label : <span className="text-(--color-faint) italic">—</span>}
      </span>
      <span className={WHY}>{t(`sync.${embed.sync_mode}`)}</span>
      <span className="mono text-meta text-(--color-faint)">{stamp.day(embed.created_at)}</span>
    </td>
  );
}

// CodeCell —— the code it answers as, and the embed's state: working, or its code is gone (why,
// and the one control: pick another code).
function CodeCell({ code, onEdit }: { code: string; onEdit: () => void }) {
  return (
    <td className={`${CELL} lg:col-span-2 flex flex-col gap-1`}>
      <CellLabel col="code" />
      {code !== '' ? <CodeWorking code={code} /> : <CodeGone onEdit={onEdit} />}
    </td>
  );
}

function CodeWorking({ code }: { code: string }) {
  const t = useTranslations('adminAccess.embedsView');
  return (
    <>
      <span className="mono text-small text-(--color-ink) break-all">{code}</span>
      <span className="font-serif text-small text-(--color-acid)">{t('working')}</span>
    </>
  );
}

function CodeGone({ onEdit }: { onEdit: () => void }) {
  const t = useTranslations('adminAccess.embedsView');
  return (
    <>
      <span className="font-serif text-body text-(--color-accent)">{t('codeGone')}</span>
      <span className={WHY}>{t('codeGoneWhy')}</span>
      <button type="button" onClick={onEdit} className={FIX}>{t('codeGoneCta')}</button>
    </>
  );
}

// OriginsCell —— where it may appear. No list means any website: that state names its risk and the
// one control that narrows it.
function OriginsCell({ origins, onEdit }: { origins: readonly string[]; onEdit: () => void }) {
  return (
    <td className={`${CELL} lg:col-span-3 flex flex-col gap-1`} data-testid="embed-origins-cell">
      <CellLabel col="where" />
      {origins.length > 0 ? <OriginList origins={origins} /> : <Anywhere onEdit={onEdit} />}
    </td>
  );
}

function OriginList({ origins }: { origins: readonly string[] }) {
  return (
    <span className="mono text-small text-(--color-ink) break-all">
      {origins.map((o) => <span key={o} className="block">{o}</span>)}
    </span>
  );
}

function Anywhere({ onEdit }: { onEdit: () => void }) {
  const t = useTranslations('adminAccess.embedsView');
  return (
    <>
      <span className="font-serif text-body text-(--color-amber)">{t('anywhere')}</span>
      <span className={WHY}>{t('anywhereWhy')}</span>
      <button type="button" onClick={onEdit} className={FIX}>{t('anywhereCta')}</button>
    </>
  );
}

function ActionsCell({
  embed, onEdit,
}: { embed: EmbedView; onEdit: (e: EmbedView) => void }) {
  const t = useTranslations('adminAccess.embeds');
  const { removeEmbed } = useEmbeds();
  const run = useAction();
  return (
    // Left-aligned: the first action starts on the column line (right-aligned, it sat off it).
    <td className={`${CELL} lg:col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1`}>
      <CellLabel col="actions" />
      <button
        type="button" data-testid={`embed-edit-${embed.id}`}
        aria-label={`${t('edit')} ${embedName(embed)}`}
        onClick={() => onEdit(embed)}
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
      >
        {t('edit')}
      </button>
      <ConfirmDelete
        label={t('delete')} name={embedName(embed)} testId={`embed-delete-${embed.id}`}
        onConfirm={() => run(() => removeEmbed(embed.id), { success: t('deleted') })}
      />
    </td>
  );
}

// SnippetRow —— one line of explanation: the full snippet (with the private key) is
// given only once, **at creation time** ([[write-with-no-receipt]] in reverse: the
// private key is a secret given once). The private key can't be retrieved from the
// list, so no usable snippet is reproduced here — just the kid, with a note to
// "delete and recreate for a new one". The actual snippet to paste lives in the
// one-time popup right after creation.
const kidSpan = (chunks: ReactNode) => <span className="mono text-(--color-ink)">{chunks}</span>;

function SnippetRow({ embed }: { embed: EmbedView }) {
  const t = useTranslations('adminAccess.embeds');
  return (
    <tr className={`${ROW} border-b border-(--color-rule)/40`}>
      <td colSpan={4} className="col-span-full pb-3">
        <p className="mono text-meta text-(--color-faint)" data-testid={`embed-keynote-${embed.id}`}>
          {/* The key id sits after a separator, labelled "key", in its own span: run on, it read as
              the sentence's last word. */}
          {t('keyNote')} · <span className="text-(--color-muted)">{t.rich('kidLabel', { kid: embed.key_id.slice(0, 8), id: kidSpan })}</span>
        </p>
      </td>
    </tr>
  );
}

function ModalSlot({
  open, existing, hook, onClose, onRevealed, onHookSecret,
}: {
  open: boolean;
  existing: EmbedView | null;
  hook: EmbedsHook;
  onClose: () => void;
  onRevealed: (e: CreatedEmbed) => void;
  onHookSecret: (secret: string) => void;
}) {
  const toast = useToast();
  const report = useReportError();
  const t = useTranslations('adminAccess.embeds');
  // A failure is thrown to the modal: a code another embed exposes is said under the code picker,
  // anything else is reported there; the modal stays open either way.
  const onCreate = useCallback(async (codeID: string, values: EmbedFormValues) => {
    // The response carries the one-time private key (and the update hook's secret, when
    // a hook URL was given) → hand it straight to the reveal popup (closing loses it).
    const created = await hook.createEmbed({ code_id: codeID, ...values });
    onClose();
    onRevealed(created);
  }, [hook, onClose, onRevealed]);
  const onUpdate = useCallback(async (id: string, values: EmbedFormValues) => {
    try {
      const secret = await hook.updateEmbed(id, values);
      toast.success(t('updated'));
      onClose();
      onHookSecret(secret);
    } catch (e) { report(e); }
  }, [hook, toast, report, t, onClose, onHookSecret]);
  return open ? (
    <EmbedCreateModal existing={existing} onClose={onClose} onCreate={onCreate} onUpdate={onUpdate} />
  ) : null;
}
