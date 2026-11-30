// PreviewSection —— /admin/preview. Design source: admin.js PreviewSection
// (1154-1219). Left sidebar = code picker (one card per code + BYOAI); right panel
// = a simulated visitor view (banner + welcome prose + suggested questions).
// What a real visitor sees is the / surface + SessionStrip; this simulates that
// experience inline so the owner can preview a scoped view without a real session.

'use client';

import { useState, type ReactNode } from 'react';

import { useTranslations } from 'next-intl';
import Link from 'next/link';

import { SectionHeader } from '@/components/admin/SectionHeader';
import { ownerFirstName } from '@/components/visitor/owner-name';
import { useAdminSession, type AdminSessionState } from '@/lib/admin/use-admin-session';
import { CodeSearchField } from '@/components/admin/CodeSearchField';
import { LoadMore } from '@/components/admin/LoadMore';
import { PUBLIC_LOOK, PUBLIC_STATE } from '@/components/admin/sections/DashboardSection';
import { useAdminDashboard, type DashboardStats } from '@/lib/admin/use-admin-dashboard';
import { useCodePicker, type CodePicker as CodePickerHook, type CodeView } from '@/lib/admin/use-codes';
import { useStamp } from '@/lib/ui/use-stamp';

export function PreviewSection() {
  const t = useTranslations('adminPages.preview');
  const picker = useCodePicker();
  const [selected, setSelected] = useState<Target | null>(null);
  // One root element: the shell makes it a subgrid of the window's columns 3–12.
  return (
    <div>
      <SectionHeader
        kicker={t('kicker')}
        slug="preview"
        action={
          // Same tab, like the top bar's "view public": the owner is already moving through admin tabs.
          <Link href="/" className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)">
            <span className="sm-g-next">{t('openPublic')}</span>
          </Link>
        }
      />
      <Intro />
      <PreviewBody picker={picker} selected={previewTarget(selected, picker.page.items)} setSelected={setSelected} />
    </div>
  );
}

function Intro() {
  const t = useTranslations('adminPages.seeAs');
  return <p className="font-serif text-body text-(--color-muted) mb-6 lg:col-span-7">{t('intro')}</p>;
}

// Who the owner can be: someone with no code, someone holding one of the codes, or someone who
// brought their own key.
type Target = CodeView | 'byoai' | 'nocode';

const idOf = (s: Target): string => (typeof s === 'string' ? s : s.id);

// previewTarget —— what the frame shows: the owner's pick, else the newest code, else BYOAI. The
// pick is held as the code itself, so a search that hides it does not un-pick it.
function previewTarget(picked: Target | null, offered: readonly CodeView[]): Target {
  return picked ?? offered[0] ?? 'byoai';
}

function PreviewBody({ picker, selected, setSelected }: {
  picker: CodePickerHook; selected: Target; setSelected: (s: Target) => void;
}) {
  const t = useTranslations('adminPages.preview');
  return picker.page.status === 'ready' ? (
    // The picker takes the first three columns of the content, the preview the other seven.
    <div className="grid grid-cols-subgrid gap-y-6">
      <CodePicker picker={picker} selected={selected} onPick={setSelected} />
      <PreviewFrame selected={selected} />
    </div>
  ) : (
    <div className="mono text-meta text-(--color-muted)">{t('loading')}</div>
  );
}

function CodePicker({ picker, selected, onPick }: {
  picker: CodePickerHook; selected: Target; onPick: (s: Target) => void;
}) {
  const t = useTranslations('adminPages.seeAs');
  const pickedID = idOf(selected);
  return (
    <div className="col-span-full lg:col-span-3 flex flex-col gap-2 border-t border-(--color-rule) pt-4" data-testid="code-picker">
      <div className="sm-smallcaps mb-2">{t('chooseWho')}</div>
      <PlainOption title={t('noCode')} line={t('noCodeLine')} active={pickedID === 'nocode'} onClick={() => onPick('nocode')} />
      <CodeSearchField value={picker.query} onChange={picker.setQuery} testid="preview-code-search" />
      {/* The codes scroll in their own box (an instance can hold dozens); "No code", the search and
          "their own key" stay in place around it. */}
      <div className="flex flex-col gap-2 sm-scroll-box" data-testid="code-picker-list">
        {picker.page.items.map((c) => (
          <CodePickerCard key={c.id} code={c} active={pickedID === c.id} onClick={() => onPick(c)} />
        ))}
        <LoadMore page={picker.page} testid="preview-codes-load-more" />
      </div>
      <PlainOption title={t('ownKey')} line={t('ownKeyLine')} active={pickedID === 'byoai'} onClick={() => onPick('byoai')} />
    </div>
  );
}

// roleLabel —— the role's **name**; falls back to a truncated id only when the name
// isn't available.
//
// This card used to print `role 0863240e…` — a truncated UUID, while every other
// place in the product uses the role name (`invited` / `public` / `ext-mcp-probe`).
// The owner would see two codes displaying the same string `0863240e…` and know they
// shared a role, without knowing which one (UX-78). The name was always at hand:
// `useRoles()` is already fetched in this admin page, and `RoleView.name` is it.
//
// Falls back to the id rather than leaving it blank when unavailable — a code
// pointing at a deleted role is a real state that happens; making it visible is
// better than making it disappear.
// The name now rides on the code row (the list joins it); the roles list pages, so it is no
// longer looked up there.
// An option is a row under a hairline, not a padded box: its words start on the column line. The
// picked one has an ink rule.
const OPTION = 'border-t py-3 text-left cursor-pointer transition-colors';
const OPTION_TONE: Record<string, string> = {
  true: 'border-(--color-ink)',
  false: 'border-(--color-rule) hover:border-(--color-ink)/40',
};

function roleLabel(code: CodeView): string {
  return code.role_name || `${code.assumed_role_id.slice(0, 8)}…`;
}

// A code option: its label, then the code and when it ends — the two things that tell codes apart.
function CodePickerCard({ code, active, onClick }: { code: CodeView; active: boolean; onClick: () => void }) {
  const t = useTranslations('adminPages.seeAs');
  const stamp = useStamp();
  const ends = code.expires_at ?? '';
  // A code ends on a calendar day (stored `${day}T23:59:59Z`): read in UTC, as the code editor does.
  const line = ends === ''
    ? t('codeLineNoEnd', { code: code.code })
    : t('codeLine', { code: code.code, date: stamp.utcDay(ends) });
  return <PlainOption title={code.label} line={line} active={active} onClick={onClick} />;
}

function PlainOption({ title, line, active, onClick }: {
  title: string; line: string; active: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={active}
      className={`${OPTION} ${OPTION_TONE[String(active)]} sm-hit`}
    >
      {/* sm-option-title: the picked option's title is weight 500 with a "▸" marker (sm-atoms.css). */}
      <div className="sm-option-title font-serif text-body text-(--color-ink)">{title}</div>
      <div className="mono text-meta text-(--color-muted) mt-1">{line}</div>
    </button>
  );
}

// The frame shows the face of whoever was picked; each of the three has its own.
function PreviewFrame({ selected }: { selected: Target }) {
  const t = useTranslations('adminPages.seeAs');
  return (
    // A hairline above, no box: a box's padding would start the preview's words off the column line.
    <div className="col-span-full lg:col-span-7 border-t border-(--color-rule) pt-4 min-h-60" data-testid="preview-frame">
      <div className="sm-smallcaps mb-4">{t('frameTitle')}</div>
      {frameFace(selected)}
    </div>
  );
}

const WORD_FACE: Record<'nocode' | 'byoai', ReactNode> = {
  nocode: <NoCodePreview />,
  byoai: <ByoaiPreview />,
};

function frameFace(selected: Target): ReactNode {
  return typeof selected === 'string' ? WORD_FACE[selected] : <CodedPreview code={selected} />;
}

// NoCodePreview —— someone who found the page with no code. Whether they can ask is the instance's
// public_chat, read the way Today reads it, with Today's words for each state.
function NoCodePreview() {
  const t = useTranslations('adminPages.seeAs');
  const { stats } = useAdminDashboard();
  return (
    <>
      <PreviewBanner>
        <span className="text-(--color-muted)">{t('noCodeBanner')}</span>
      </PreviewBanner>
      {stats === null ? null : <NoCodeReach stats={stats} />}
    </>
  );
}

function NoCodeReach({ stats }: { stats: DashboardStats }) {
  const tc = useTranslations('adminShell.dashboard.today.reach.public');
  const state = PUBLIC_STATE[stats.publicChat] ?? 'closed';
  const look = PUBLIC_LOOK[state];
  return (
    <>
      <p className={`font-serif text-lead mt-4 ${look.tone}`}>{tc(`${state}.state`)}</p>
      <p className="font-serif text-body text-(--color-muted) mt-2">{tc(`${state}.why`, { n: stats.publicCount })}</p>
      <Link href={look.href} className="sm-hit inline-flex items-center mt-3 mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2">
        <span className="sm-g-next">{tc(`${state}.cta`)}</span>
      </Link>
    </>
  );
}

function ByoaiPreview() {
  const t = useTranslations('adminPages.preview');
  const ts = useTranslations('adminPages.seeAs');
  return (
    <>
      <PreviewBanner>
        <span className="text-(--color-muted)">{t('byoaiBannerMode')}</span>
        <BannerDot />
        <span>{t('byoaiBannerModel')}</span>
        <BannerDot />
        <span>{t('byoaiBannerScope')}</span>
      </PreviewBanner>
      <p className="font-serif text-lead text-(--color-ink) mt-4">
        {t('byoaiWelcome')}
      </p>
      <CanRead scope={ts('scopeOwnKey')} />
    </>
  );
}

// CanRead —— the one line that answers "what will they read": the slice their tier opens.
function CanRead({ scope }: { scope: string }) {
  const t = useTranslations('adminPages.seeAs');
  return <p className="font-serif text-body text-(--color-ink) mt-4">{t('canRead', { scope })}</p>;
}

// CodedPreview —— this panel is labeled "PREVIEW · VISITOR VIEW", so it must render **the
// visitor's actual copy**.
//
// The previous version assembled it itself from adminPages.preview.codedWelcome*, and printed
// the first 8 chars of assumed_role_id in the sentence — a visitor never sees the internal id,
// and the owner would then never see what this code actually presents (F-C-9).
// It now reads visitor.codedWelcome: the same copy the visitor gets, with a real handle and code label.
// ownerName —— the name the visitor copy says, the same way VisitorPreviewModal says it: the owner's
// first name, the handle only when no name is set.
function ownerName(s: AdminSessionState): string {
  return s.kind === 'ready' ? ownerFirstName(s.session.full_name, s.session.handle) : '';
}

function CodedPreview({ code }: { code: CodeView | null }) {
  const t = useTranslations('adminPages.preview');
  const tv = useTranslations('visitor.chatRoom');
  const ts = useTranslations('adminPages.seeAs');
  const handle = ownerName(useAdminSession());
  return code === null ? (
    <p className="mono text-meta text-(--color-faint)">{t('selectCode')}</p>
  ) : (
    <>
      <PreviewBanner>
        <span className="text-(--color-muted)">{code.label}</span>
        <BannerDot />
        <span>{t('codedBannerCode', { code: code.code })}</span>
      </PreviewBanner>
      <p className="font-serif text-lead text-(--color-ink) mt-4">
        {tv.rich('codedWelcome', {
          // greeting —— on the visitor side it's "Hi, {name}"; there's no one in the preview yet,
          // so this puts a neutral phrase in the role's greeting slot, the rest of the sentence
          // follows the visitor copy as-is.
          greeting: t('previewGreeting'),
          handle,
          code: code.code,
          codeLabel: code.code, // the other locales still say {codeLabel} until translation

          accent: (chunks) => <span className="text-(--color-ink)">{chunks}</span>,
        })}
      </p>
      {/* The visitor reads three parts: welcome + this redaction note + a lead-in. What the owner
          most needs to see in preview is the second part — whether this code actually tells the
          visitor "some things aren't shown to you". */}
      <p className="font-serif text-body text-(--color-muted) mt-2">
        {tv('codedRedaction', { handle })}
      </p>
      <CanRead scope={ts('scopeCode', { role: roleLabel(code) })} />
      <SuggestedBlock questions={code.ghosts} />
    </>
  );
}

function SuggestedBlock({ questions }: { questions?: string[] }) {
  const t = useTranslations('adminPages.preview');
  return questions && questions.length > 0 ? (
    <div className="mt-5">
      <div className="sm-smallcaps mb-2">{t('suggestedByYou')}</div>
      <ul className="flex flex-col gap-1 list-none p-0 m-0">
        {questions.slice(0, 4).map((q, i) => (
          <li key={i} className="font-serif italic text-body text-(--color-muted)">
            &ldquo;{q}&rdquo;
          </li>
        ))}
      </ul>
    </div>
  ) : null;
}

function PreviewBanner({ children }: { children: ReactNode }) {
  return (
    // One line of running text (not a flex run), so it starts on the column line and wraps as text.
    <div className="mono text-meta tracking-[0.06em] text-(--color-muted) py-2 border-y border-(--color-rule)">
      {children}
    </div>
  );
}

function BannerDot() {
  return <span className="text-(--color-faint) mx-2">·</span>;
}
