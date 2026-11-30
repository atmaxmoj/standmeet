// PageStateCells —— the two facts a page row answers: which version is live now (with the cause
// and the one control that changes it), and who can open the page.
//
// A page is in exactly one of six faces, each with its own word, its own sentence and its own
// control: live · building · ready, not live · build failed · not live · the starter page (the
// homepage before the owner publishes one). The face is read from the row's build fields; nothing
// here stores it.

'use client';

import { useTranslations } from 'next-intl';

import Link from 'next/link';

import { AccessCell } from '@/components/admin/sections/MicrositeAccessCell';
import type { MicrositeSummary } from '@/lib/admin/use-microsites';
import { useStamp } from '@/lib/ui/use-stamp';

type Face = 'live' | 'building' | 'ready' | 'failed' | 'off' | 'default';

// The list row carries no build error text (its latest_build_id is the last build that worked, and
// the failed build's id is not on the wire), so the failed face states the fact and sends the owner
// to the editor, which shows the build's own error.

const FACE_TONE: Record<Face, string> = {
  live: 'text-(--color-acid)',
  building: 'text-(--color-ink)',
  ready: 'text-(--color-ink)',
  failed: 'text-(--color-accent)',
  off: 'text-(--color-muted)',
  default: 'text-(--color-muted)',
};

// fresh —— the newest build is not the live one: something new is building, waiting or broken.
const latestOf = (p: MicrositeSummary): string => p.latest_build_id ?? '';
const liveOf = (p: MicrositeSummary): string => p.live_build_id ?? '';

function fresh(p: MicrositeSummary): boolean {
  return latestOf(p) !== '' && latestOf(p) !== liveOf(p);
}

const status = (p: MicrositeSummary): string => p.latest_build_status ?? '';
const SETTLED = new Set(['built', 'failed']);

// The first rule that holds names the face; a page with none of them is not live.
const FACE_RULES: readonly (readonly [(p: MicrositeSummary) => boolean, Face])[] = [
  [(p) => fresh(p) && status(p) === 'failed', 'failed'],
  [(p) => fresh(p) && !SETTLED.has(status(p)), 'building'],
  [(p) => fresh(p) && status(p) === 'built', 'ready'],
  [(p) => p.has_live, 'live'],
];

function matchFace(p: MicrositeSummary): Face {
  return FACE_RULES.find(([holds]) => holds(p))?.[1] ?? 'off';
}

// No row at all is the homepage before the owner publishes one: the starter page.
function faceOf(p: MicrositeSummary | undefined): Face {
  return p === undefined ? 'default' : matchFace(p);
}

// LiveState —— the state word, why it is so, and the one control. Every control opens the page's
// editor, where publishing and rebuilding happen. A live page has nothing to fix, so it carries no
// control here: the row's own actions (edit, view live) are the next step. The homepage card keeps
// its single edit link in its actions, so it asks for no control here either (`bare`).
export function LiveState({ page, slug, bare = false }: {
  page: MicrositeSummary | undefined; slug: string; bare?: boolean;
}) {
  const t = useTranslations('adminPages.pagesView.face');
  const stamp = useStamp();
  const face = faceOf(page);
  const why = t(`${face}.why`, { date: stamp.day(updatedOf(page)) });
  return (
    <div className="flex flex-col gap-1" data-testid={`microsite-state-${slug}`} data-state={face}>
      <span className={`font-serif text-body ${FACE_TONE[face]}`}>{t(`${face}.state`)}</span>
      <span className="font-serif text-small text-(--color-muted)">{why}</span>
      <FaceControl show={wantsControl(face, bare)} href={`/admin/edit/${slug}`} label={t(`${face}.cta`)} />
    </div>
  );
}

const updatedOf = (p: MicrositeSummary | undefined): string => p?.updated_at ?? '';
const wantsControl =(face: Face, bare: boolean): boolean => !bare && face !== 'live';

function FaceControl({ show, href, label }: { show: boolean; href: string; label: string }) {
  return show ? (
    <Link href={href} className="sm-hit inline-flex items-center self-start mono text-meta tracking-[0.14em] uppercase text-(--color-ink) underline underline-offset-4 hover:decoration-2">
      {label}
    </Link>
  ) : null;
}

// Who can open a page, from the two facts the row has: open to everyone, and which codes are bound.
const WHO: Record<string, string> = {
  'true:true': 'everyoneAndCodes',
  'true:false': 'everyone',
  'false:true': 'codes',
  'false:false': 'nobody',
};

export function WhoCanOpen({ page }: { page: MicrositeSummary }) {
  const t = useTranslations('adminPages.pagesView.who');
  const codes = page.bound_codes ?? [];
  const key = WHO[`${page.open_without_code === true}:${codes.length > 0}`] ?? 'nobody';
  return (
    <div className="flex flex-col gap-2">
      <span className="font-serif text-body text-(--color-ink)" data-testid={`microsite-codes-${page.slug}`}>
        {t(key, { codes: codes.join(' · ') })}
      </span>
      <NobodyWhy show={key === 'nobody'} />
      <AccessCell page={page} />
    </div>
  );
}

function NobodyWhy({ show }: { show: boolean }) {
  const t = useTranslations('adminPages.pagesView.who');
  return show ? <span className="font-serif text-small text-(--color-muted)">{t('nobodyWhy')}</span> : null;
}
