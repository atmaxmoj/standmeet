// PageEditor — the microsite editor at its own route /admin/edit/<slug> (owner: "点进去有编辑器，
// 能有一些基础的文件系统，widget管理，那些轻量级编辑器的东西"). A small IDE: a file list (a page can
// have several source files), a CodeMirror editor per file, the importable SDK widgets, and a live
// render on the right. The list page (/admin/microsites) is now just the list and links here.
//
// The heavy editing pieces are open source (CodeMirror 6 via @uiw/react-codemirror), not hand-rolled.

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';

import { useReturnFocus } from '@/components/admin/atoms/ConfirmDelete';
import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { useFieldError, type FieldError } from '@/components/admin/sections/field-error';
import { focusField } from '@/components/admin/sections/focus-field';
import { SeoPanel } from '@/components/admin/sections/microsites/SeoPanel';
import { EditorViewToggle } from '@/components/admin/sections/microsites/EditorViewToggle';
import { SlugNameEditor } from '@/components/admin/sections/microsites/SlugNameEditor';
import { editorGridCls, editorColCls, type EditorView } from '@/lib/admin/editor-view';
import { shipSettled, useAutoBuild, usePublishing } from '@/lib/admin/use-auto-build';
import { useAdminSession } from '@/lib/admin/use-admin-session';
import { WidgetPanel } from '@/components/admin/sections/microsites/WidgetPanel';
import { STARTER } from '@/lib/admin/microsite-imports';
import {
  loadDraft, stageFiles, previewView, previewIsLive, usePinnedPreviewSrc,
  useMicrosite, type BuildView, type MicrositeSummary, type DraftFiles, type FreshSlugs,
} from '@/lib/admin/use-microsites';
import { useToast } from '@/lib/ui/toast';
import { useAction } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

const NEW = 'new';

// openExisting — load an existing page's files into the editor (skipped for a brand-new page), then
// auto-build a preview so the render on the right is fresh the moment the owner walks in, with no
// manual "build preview" click (owner: "每次点进去自动触发一下build preview"). Build failure is
// left to surface through setBuild (BuildLine) — it must not stop the files from loading.
async function openExisting(
  slug: string,
  setFiles: (f: DraftFiles) => void,
  setActive: (p: string) => void,
  setBuild: (b: BuildView | null) => void,
): Promise<void> {
  const files = await loadDraft(slug).catch((): DraftFiles => ({}));
  const paths = Object.keys(files);
  const hasFiles = paths.length > 0;
  const resolved: DraftFiles = hasFiles ? files : { 'App.tsx': STARTER };
  setFiles(resolved);
  setActive(hasFiles ? paths[0]! : 'App.tsx');
  setBuild(null);
  await stageFiles(slug, resolved, setBuild).catch(() => undefined);
}

export function PageEditor({ slug }: { slug: string }) {
  const t = useTranslations('adminPages.microsites');
  const run = useAction();
  const isNew = slug === NEW;
  const [pageSlug, setPageSlug] = useState(isNew ? '' : slug);
  const [files, setFiles] = useState<DraftFiles>({ 'App.tsx': STARTER });
  const [active, setActive] = useState('App.tsx');
  const [build, setBuild] = useState<BuildView | null>(null);
  // Editor layout gear: code-only / split (default) / render-only. Both columns stay mounted and
  // are hidden by CSS, so toggling never remounts CodeMirror or the preview (no flicker, no lost
  // build/long-poll).
  const [view, setView] = useState<EditorView>('split');

  useEffect(() => {
    void (isNew ? Promise.resolve() : openExisting(slug, setFiles, setActive, setBuild));
  }, [slug, isNew]);

  // A new page's slug must be new: the editor creates it, never adopts an existing page (FreshSlugs).
  // A slug the create refuses (already used, or `home`) is said under the slug field — from an
  // auto-build or a publish alike. Once created, the slug is in `fresh` and later builds write to it.
  const slugErr = useFieldError('slug', 'microsite-slug', pageSlug);
  const [fresh] = useState<FreshSlugs | undefined>(() => (isNew ? new Set<string>() : undefined));

  // Auto-build on edit: the preview follows live as the owner types (debounced), no "build preview"
  // click. Hung off the edit handler so a programmatic draft load (openExisting) never triggers it.
  // Its refusal marks the slug field without taking focus (mark): the owner is still typing in the
  // editor, and the keys must land there. Only the Publish press moves focus (take, in guard).
  const { schedule: scheduleBuild, settle } = useAutoBuild(pageSlug, files, setBuild, fresh, slugErr.mark);
  const setActiveContent = useCallback((v: string) => {
    setFiles((prev) => ({ ...prev, [active]: v }));
    scheduleBuild();
  }, [active, scheduleBuild]);

  const addFile = useCallback((path: string) => {
    setFiles((prev) => (path === '' || prev[path] !== undefined) ? prev : { ...prev, [path]: '' });
    setActive((cur) => (path === '' ? cur : path));
  }, []);

  // Publish takes over the edit it follows: the pending auto-build becomes this build (settle), so
  // one build goes live and one build writes the status line.
  // Publish stays pressable (MWG forms): with no slug yet, the line beside it already says a page
  // needs one, and the press puts focus in the slug field.
  // It returns the publish's promise, so the button shows pending while it runs.
  const toast = useToast();
  const { publishing, track } = usePublishing();
  const publish = useCallback(() => (pageSlug.trim() === ''
    ? focusField('microsite-slug', NEED_SLUG_ID)
    : run(slugErr.guard(async () => {
      await track(shipSettled(pageSlug.trim(), files, build, settle, setBuild, fresh));
      toast.success(t('published'));
    }), { key: 'microsite-publish' })
  ), [run, pageSlug, files, build, settle, t, toast, slugErr, fresh, track]);

  return (
    <div data-testid="microsite-editor">
      <EditorHeader slug={pageSlug} isNew={isNew} onSlug={setPageSlug} slugErr={slugErr} />
      <EditorViewToggle view={view} onChange={setView} />
      {/* gap-6 = the page gutter: two equal halves of the ten content tracks with a 24 gap are
          exactly five tracks each, so both panes start and end on column lines. */}
      <div className={`${editorGridCls(view)} gap-6`}>
        <div className={editorColCls(view, 'code')} data-testid="microsite-code-col">
          <FileTabs files={files} active={active} onSwitch={setActive} onAdd={addFile} />
          <div className="border border-(--color-rule) rounded-b-[3px] overflow-hidden" data-testid="microsite-source">
            <CodeMirror
              value={files[active] ?? ''}
              onChange={setActiveContent}
              extensions={[javascript({ jsx: true, typescript: true })]}
              theme="dark"
              height="440px"
              className="text-small"
            />
          </div>
          <EditorActions slug={pageSlug} build={build} onPublish={publish} publishing={publishing} />
          <SeoPanel slug={pageSlug} />
          <WidgetPanel />
        </div>
        <div className={editorColCls(view, 'render')} data-testid="microsite-render-col">
          <PreviewPane slug={pageSlug} />
        </div>
      </div>
    </div>
  );
}


// The reserved home page is served at the site ROOT — it has no /p/<slug> address and can't be renamed.
const HOME = 'home';

// EditorHeader — back to the list + the page's identity: a new page picks its slug (SlugField); an
// existing page's name is edited in place (SlugNameEditor); the home page shows the DOMAIN it serves.
function EditorHeader(
  { slug, isNew, onSlug, slugErr }: { slug: string; isNew: boolean; onSlug: (v: string) => void; slugErr: FieldError },
) {
  const t = useTranslations('adminPages.microsites');
  return (
    <div className="mb-4 grid grid-cols-subgrid">
      <Link
        href="/admin/microsites"
        className="sm-hit inline-flex items-center col-span-full mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
      >
        <span data-testid="microsite-back" className="sm-g-back">{t('backToList')}</span>
      </Link>
      {isNew
        ? <SlugField value={slug} onChange={onSlug} err={slugErr} />
        : slug === HOME ? <HomeDomainHeading /> : <SlugNameEditor slug={slug} />}
    </div>
  );
}

// HomeDomainHeading — the home page IS the site root, so its address is the owner's DOMAIN, not
// /p/home (owner: "homepage 这边就应该显示域名").
function HomeDomainHeading() {
  const t = useTranslations('adminPages.microsites');
  const session = useAdminSession();
  const domain = session.kind === 'ready' ? domainOf(session.session.public_url) : '';
  return (
    <div className="col-span-full flex items-baseline gap-3 mt-2 flex-wrap">
      <h2 data-testid="microsite-home-domain" className="font-serif text-title text-(--color-ink)">{domain}</h2>
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{t('homepageBadge')}</span>
    </div>
  );
}

// domainOf — the bare host for display (drop scheme + trailing slash). Empty stays empty.
function domainOf(publicURL: string): string {
  return publicURL.replace(/^https?:\/\//, '').replace(/\/+$/, '');
}

function SlugField({ value, onChange, err }: { value: string; onChange: (v: string) => void; err: FieldError }) {
  const t = useTranslations('adminPages.microsites');
  return (
    <div className="col-span-full mt-2">
      <label className="block">
        <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint) block mb-1">
          {t('slugLabel')}
        </span>
        <input
          type="text" value={value} placeholder={t('slugPlaceholder')} data-testid="microsite-slug"
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          autoFocus onChange={(e) => onChange(e.target.value)} className="sm-field-input sm-mono"
        />
      </label>
      {/* The reason's line is held open while empty: a reason that appears while the owner types
          in the editor below does not move it. */}
      <FieldReason id={err.reasonId} text={err.reason} className="sm-field-reason-held" />
    </div>
  );
}

// FileTabs — a page can hold several source files; switch between them, and add one. A small file
// system, not a full tree (pages are a handful of files).
function FileTabs(
  { files, active, onSwitch, onAdd }:
  { files: DraftFiles; active: string; onSwitch: (p: string) => void; onAdd: (p: string) => void },
) {
  const t = useTranslations('adminPages.microsites');
  return (
    <div
      className="flex items-stretch gap-1 overflow-x-auto"
      data-testid="microsite-files"
    >
      {Object.keys(files).map((path) => (
        <FileTab key={path} path={path} active={path === active} onSwitch={onSwitch} />
      ))}
      <AddFileButton onAdd={onAdd} label={t('addFile')} />
    </div>
  );
}

function FileTab(
  { path, active, onSwitch }: { path: string; active: boolean; onSwitch: (p: string) => void },
) {
  const tone = active
    ? 'bg-(--color-paper) text-(--color-ink) border-(--color-rule)'
    : 'text-(--color-muted) border-transparent hover:text-(--color-ink)';
  return (
    <button
      type="button" onClick={() => onSwitch(path)} data-testid={`microsite-file-${path}`}
      aria-current={active ? 'true' : undefined}
      className={`sm-hit mono text-meta px-3 py-2 border border-b-0 rounded-t-[3px] whitespace-nowrap ${tone}`}
    >
      {path}
    </button>
  );
}

// AddFileButton — an inline text field, not a window.prompt: the browser dialog is ugly and can't
// be driven in a test. Click the label → type a path → Enter (or blur) creates the file.
function AddFileButton(
  { onAdd, label }: { onAdd: (p: string) => void; label: string },
) {
  const t = useTranslations('adminPages.microsites');
  const [adding, setAdding] = useState(false);
  // Enter closes the field: focus returns to the add button (a blur-close keeps focus where it went).
  const addRef = useReturnFocus(adding);
  const [name, setName] = useState('');
  const commit = useCallback(() => {
    onAdd(name.trim());
    setName('');
    setAdding(false);
  }, [name, onAdd]);
  // While adding, the button's words stay on screen as the field's visible label.
  return adding ? (
    <label className="flex items-baseline gap-2 mono text-meta text-(--color-muted) whitespace-nowrap">
      <span>{label}</span>
      <input
        autoFocus value={name} placeholder={t('addFilePlaceholder')} data-testid="microsite-add-file-input"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => setName(e.target.value)}
        enterKeyHint="done" onKeyDown={(e) => (e.key === 'Enter' ? commit() : undefined)}
        onBlur={commit}
        className="mono text-meta px-2 py-2 w-36 bg-transparent border-b border-(--color-accent) text-(--color-ink)"
      />
    </label>
  ) : (
    <button
      type="button" ref={addRef} onClick={() => setAdding(true)} data-testid="microsite-add-file"
      className="sm-hit mono text-meta px-2 py-2 text-(--color-ink) underline underline-offset-4 hover:decoration-2 whitespace-nowrap"
    >
      {label}
    </button>
  );
}

// PreviewPane — the page's live render, resolved from the shared microsites list by slug. Its own
// component so PageEditor doesn't carry the list lookup + empty/render branch.
function PreviewPane({ slug }: { slug: string }) {
  const { row: staged } = useMicrosite(slug.trim());
  return staged === undefined ? <PreviewEmpty /> : <EditorPreview page={staged} />;
}

// EditorActions — no manual "build preview" button: the page auto-compiles as the owner types
// (useAutoBuild) and on open, so the preview is always current (owner: "他应该自己 compile，时刻都是
// 最新的"). What's left is Publish (promote the current build live) + the live build status.
function EditorActions(
  { slug, build, onPublish, publishing }:
  { slug: string; build: BuildView | null; onPublish: () => unknown; publishing: boolean },
) {
  const t = useTranslations('adminPages.microsites');
  const noSlug = slug.trim() === '';
  const pending = usePending();
  return (
    <div className="flex flex-wrap items-center gap-3 mt-3">
      <button
        type="button" {...pending.props(onPublish)}
        data-testid="microsite-publish" className="sm-pending sm-btn sm-btn-solid sm-btn-sm sm-hit"
      >
        {t('publish')}
      </button>
      {/* Always mounted (role="status"): a build failure, which moves no focus, is announced when its
          text appears. The need-a-slug hint sits outside it: a publish with no slug moves focus into
          the slug field, which reads the hint once through describedby. */}
      <span>
        {noSlug ? <NeedSlugHint /> : null}
        <span role="status">
          {noSlug ? null : <BuildLine build={build} />}
          <PublishingNote show={publishing} />
        </span>
      </span>
    </div>
  );
}

// PublishingNote —— while a publish is pending: the page goes live only if this tab stays open.
function PublishingNote({ show }: { show: boolean }) {
  const t = useTranslations('adminPages.microsites');
  return show ? (
    <span data-testid="microsite-publishing" className="block mono text-meta text-(--color-ink)">{t('publishingKeepOpen')}</span>
  ) : null;
}

// NeedSlugHint — why publish does nothing yet: a new page needs a slug before it can be built (the
// slug is the page's address). Says so, rather than leaving the owner to guess.
// NEED_SLUG_ID —— its id; a publish with no slug lists it in the slug field's aria-describedby.
const NEED_SLUG_ID = 'microsite-need-slug';

function NeedSlugHint() {
  const t = useTranslations('adminPages.microsites');
  return (
    <span id={NEED_SLUG_ID} data-testid="microsite-need-slug" className="sm-g-up mono text-meta text-(--color-faint)">
      {t('needSlug')}
    </span>
  );
}

function BuildLine({ build }: { build: BuildView | null }) {
  return build === null ? null : <BuildState build={build} />;
}

function BuildState({ build }: { build: BuildView }) {
  return build.status === 'failed'
    ? <BuildFailed message={build.error_message ?? ''} />
    : <BuildProgress built={build.status === 'built'} />;
}

function BuildFailed({ message }: { message: string }) {
  const t = useTranslations('adminPages.microsites');
  return (
    <span data-testid="microsite-build-failed" className="mono text-meta text-(--color-accent)">
      {t('buildFailed')} · {message}
    </span>
  );
}

function BuildProgress({ built }: { built: boolean }) {
  const t = useTranslations('adminPages.microsites');
  return (
    <span data-testid="microsite-build-status" className="mono text-meta text-(--color-muted)">
      {built ? t('buildBuilt') : t('buildRunning')}
    </span>
  );
}

// EditorPreview — the page's live staging render, following builds via the shared long-poll.
function EditorPreview({ page }: { page: MicrositeSummary }) {
  const t = useTranslations('adminPages.microsites');
  const view = previewView(page);
  const src = usePinnedPreviewSrc(view.buildID, view.src);
  return src === '' ? <PreviewEmpty /> : (
    // The state line has no side padding (its words start and end on the pane's column lines); the
    // frame below it carries the border.
    <div data-testid="microsite-staging">
      <div className="flex items-baseline justify-between gap-3 py-2">
        <span data-testid="microsite-preview-state" className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
          {previewIsLive(page) ? t('visibilityState.live') : t('visibilityState.staging')}
        </span>
        {/* data-build-id — WHICH build the panel currently believes in. Without it, "the client
            never heard about the new build" and "it heard and is showing the old one" render
            identically: an unchanged preview. Every link in the follow chain (Signal → /wait →
            worker cursor → iframe key) reads correct on inspection, so this is the one fact none
            of them can settle from the outside. */}
        <span
          data-testid="microsite-staging-state" data-build-id={view.buildID}
          className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)"
        >
          {view.status}
        </span>
      </div>
      <iframe
        key={view.buildID} data-testid="microsite-staging-frame" src={src}
        title={t('stagingFrameTitle')} sandbox="allow-scripts"
        className="w-full h-[440px] border border-(--color-rule) bg-(--color-paper)"
      />
    </div>
  );
}

function PreviewEmpty() {
  const t = useTranslations('adminPages.microsites');
  return (
    <div
      data-testid="microsite-preview-empty"
      className="border-t border-dashed border-(--color-rule) pt-4 h-[440px] mono text-meta text-(--color-faint)"
    >
      {t('previewEmpty')}
    </div>
  );
}
