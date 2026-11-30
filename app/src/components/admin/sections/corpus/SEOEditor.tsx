// SEOEditor —— the "who can read" panel of a note or an output: the one control for reach.
//
// Two tiers, each with one sentence that says what it means for a visitor (the product cannot
// store "only me" yet):
//   people with a code  — and a pointer to the code's own "keep out of this code" control;
//   everyone            — anyone can ask about it and read it on the page; the AI may cite it.
// The search-engine line (what link previews show) lives under "more": a newcomer does not need it
// to decide who reads the note.
//
// The product saves reach apart from the note's text, so the panel has its own button. The note's
// save also carries a reach change: the panel reports its unsaved draft (onDraft), and the edit
// form saves it before the note, so picking a reach and pressing "save the note" never drops it.

'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';

import type { SEOUpdateInput } from '@/lib/admin/use-corpus-actions';
import { runWith, useReachBaseline } from '@/lib/admin/use-corpus-form';
import { usePending } from '@/lib/ui/use-pending';

export interface SEOEditorInitial {
  excerpt: string;
  published: boolean;
}

type Props = {
  testidPrefix: string;
  initial: SEOEditorInitial;
  busy: boolean;
  // onSave —— resolves true when the save went through.
  onSave: (input: SEOUpdateInput) => Promise<boolean>;
  // onDraft —— the unsaved reach (null once it matches what is saved), for the note's save.
  onDraft?: (draft: SEOUpdateInput | null) => void;
};

export type Tier = 'codes' | 'all';
const TIER_OF: Record<string, Tier> = { true: 'all', false: 'codes' };

const LABEL = 'mono text-meta tracking-[0.14em] uppercase text-(--color-muted)';

// SAVE_LOOK —— keyed by "the note's save carries this reach" (onDraft given). Then "save the note"
// is the screen's one primary, so this button steps back to ghost; standing alone it stays solid.
const SAVE_BASE = 'sm-corpus-min2 sm-hit mono text-meta tracking-[0.16em] uppercase px-3 py-1 transition-colors disabled:opacity-40';
const SAVE_LOOK: Record<string, string> = {
  true: `${SAVE_BASE} text-(--color-muted) hover:text-(--color-ink)`,
  false: `${SAVE_BASE} text-(--color-paper) bg-(--color-ink) hover:bg-(--color-accent)`,
};

export function SEOEditor(props: Props) {
  const t = useTranslations('adminCorpus.common');
  const [tier, setTier] = useState<Tier>(TIER_OF[String(props.initial.published)] ?? 'codes');
  const [description, setDescription] = useState(props.initial.excerpt);
  const input = { excerpt: description, published: tier === 'all' };
  const baseline = useReachBaseline(input, props.onDraft);
  const onSave = () => void runWith(() => props.onSave(input), baseline.markSaved);
  // Pending, not disabled, while a save runs: aria-busy + sm-pending's "…"; the words stay fixed.
  const pending = usePending(props.busy);
  return (
    <div
      // No rule of its own: the edit slot above already draws one, and a second rule stacked
      // over it read as empty lines on a phone.
      className="flex flex-col gap-4"
      data-testid={`${props.testidPrefix}-seo-form`}
    >
      <TierChoice name={props.testidPrefix} tier={tier} setTier={setTier} />
      <More description={description} setDescription={setDescription} testid={props.testidPrefix} />
      <div className="sm-corpus-tracks justify-end">
        <button
          type="button"
          {...pending.props(onSave)}
          data-testid={`${props.testidPrefix}-seo-save`}
          className={`sm-pending ${SAVE_LOOK[String(props.onDraft !== undefined)]!}`}
        >
          {t('saveLanding')}
        </button>
      </div>
    </div>
  );
}

// TierChoice —— the three tiers as one radio group. Shared by this panel and "write a note". The
// visible heading is the fieldset's <legend>, so the group's name is typed once.
export function TierChoice({ name, tier, setTier }: { name: string; tier: Tier; setTier: (t: Tier) => void }) {
  const tr = useTranslations('adminCorpus.reach');
  return (
    <fieldset className="flex flex-col gap-3 m-0 p-0 border-0">
      <legend className={`${LABEL} m-0 p-0 mb-3`}>{tr('heading')}</legend>
      <TierOption
        name={name} value="codes" current={tier} onPick={setTier} title={tr('codes')}
        line={tr('codesLine')} extra={<KeepOut />}
      />
      <TierOption
        name={name} value="all" current={tier} onPick={setTier}
        title={tr('all')} testid={`${name}-seo-indexed`} line={tr('allLine')}
      />
    </fieldset>
  );
}

// TierOption —— the label holds the tier's name only; its sentence is a sibling the radio points at
// with aria-describedby (inside the label, it joined the radio's name). `extra` sits below the
// sentence and is not part of the description.
function TierOption({ name, value, current, onPick, title, line, extra, testid }: {
  name: string; value: Tier; current: Tier; onPick: (t: Tier) => void;
  title: string; line: string; extra?: ReactNode; testid?: string;
}) {
  const lineId = `reach-${name}-${value}-line`;
  return (
    // No hang: on a phone a hanging radio touched the screen edge, and on wide screens the panel's
    // left gutter borders the note column, so a hanging radio collided with it.
    <div className="flex items-baseline gap-1 sm:gap-2">
      <input
        type="radio" id={`reach-${name}-${value}`} name={`reach-${name}`} value={value}
        checked={current === value} onChange={() => onPick(value)}
        aria-describedby={lineId}
        data-testid={testid}
        className="m-0 w-3 h-3 sm:w-4 sm:h-4 shrink-0"
      />
      <span className="flex flex-col gap-1">
        <label htmlFor={`reach-${name}-${value}`} className="sm-hit inline-flex items-center mono text-small text-(--color-ink) cursor-pointer">{title}</label>
        <p id={lineId} className="m-0 font-serif text-small text-(--color-muted)">{line}</p>
        {extra}
      </span>
    </div>
  );
}

// KeepOut —— under "people with a code": keeping one code out of a note is that code's own control
// (its card in codes), so this panel points there instead of listing codes.
function KeepOut() {
  const tr = useTranslations('adminCorpus.reach');
  return (
    <span className="font-serif text-small text-(--color-muted)">
      {tr.rich('keepOutHint', {
        link: (c) => <Link href="/admin/codes" className="sm-hit inline-flex items-center text-(--color-ink) underline underline-offset-4">{c}</Link>,
      })}
    </span>
  );
}

function More({ description, setDescription, testid }: {
  description: string; setDescription: (v: string) => void; testid: string;
}) {
  const t = useTranslations('adminCorpus.seoEditor');
  const tp = useTranslations('adminCorpus.placeholder');
  const tr = useTranslations('adminCorpus.reach');
  const id = useId();
  return (
    <details>
      <summary className="sm-hit mono text-small text-(--color-muted) cursor-pointer"><span className="sm-g-more">{tr('more')}</span></summary>
      {/* The label holds the field's name only, tied to the box by htmlFor. */}
      <label htmlFor={id} className={`${LABEL} block pt-3 mb-1`}>{t('description')}</label>
      <textarea
        id={id}
        rows={2}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        spellCheck={false}
        placeholder={tp('seoDescription')}
        data-testid={`${testid}-seo-description`}
        className="w-full bg-transparent border border-(--color-muted) p-2 font-serif text-body"
      />
    </details>
  );
}
