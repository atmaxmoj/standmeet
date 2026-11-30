// MarketplaceTab —— search bar + source segmented + 2-col card grid.
// Aggregates github + skillsmp; install button writes a local copy.
//
// Design source: docs/design/project/admin.js.

'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { LoadMore } from '@/components/admin/LoadMore';
import { PickerSearchField } from '@/components/admin/PickerSearchField';
import { MarketplaceCard } from '@/components/admin/sections/agent-skills/MarketplaceCard';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import {
  type Marketplace,
} from '@/lib/admin/agent-skills-types';
import type {
  AgentSkillsHook, SourceFilter,
} from '@/lib/admin/use-agent-skills';
import { useAction, useActionState } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

import styles from '@/components/admin/sections/agent-skills/MarketplaceTab.module.css';

const SOURCES: ReadonlyArray<{ value: SourceFilter; label: string }> = [
  { value: 'all',      label: 'all' },
  { value: 'github',   label: 'github' },
  { value: 'skillsmp', label: 'skillsmp' },
];

export function MarketplaceTab({ hook }: { hook: AgentSkillsHook }) {
  return (
    <div className={styles.root}>
      <Intro />
      <SearchBar hook={hook} />
      <ResultsGrid hook={hook} />
      <MarketLoadMore hook={hook} />
      <ManualInstall hook={hook} />
    </div>
  );
}

// ManualInstall —— paste a SKILL.md found/downloaded anywhere and install it
// directly (no marketplace, no network). Backend parses frontmatter + body.
function ManualInstall({ hook }: { hook: AgentSkillsHook }) {
  const t = useTranslations('adminIntegrations.marketplaceTab');
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.manual}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={styles.manualToggle}
        data-testid="marketplace-manual-toggle"
        aria-expanded={open}
      >
        {/* aria-expanded carries open/closed, so the name stays fixed; sm-g-more draws ▸ / ▾ from it. */}
        <span className="sm-g-more">{t('pasteToggle')}</span>
      </button>
      {open ? <ManualForm hook={hook} /> : null}
    </div>
  );
}

function ManualForm({ hook }: { hook: AgentSkillsHook }) {
  const [run, busy] = useActionState();
  // Pending, not disabled: aria-busy while the install runs, and a repeat press is ignored.
  const pending = usePending(busy);
  const t = useTranslations('adminIntegrations.marketplaceTab');
  const [md, setMd] = useState('');
  const [name, setName] = useState('');
  const id = useId();
  // The button stays enabled: an empty paste is named in the reason line and the paste field
  // takes focus, flagged invalid and pointing at that line.
  const { missing, gate } = useRequiredGate(`${id}-empty`);
  // The fields clear only after the install succeeded; a refusal keeps what was pasted.
  const install = () => void run(async () => {
    await hook.installManual(md, name);
    setMd('');
    setName('');
  }, { key: 'skill-manual-install', success: t('installedToast') });
  const onInstall = () => gate([{ key: 'manualEmpty', testid: 'marketplace-manual-md', value: md }], install);
  return (
    <div className={styles.manualBody}>
      <p className={styles.manualHint}>
        {t.rich('manualHint', {
          ink: (chunks) => <span className={styles.introInk}>{chunks}</span>,
        })}
      </p>
      <div className={styles.manualForm}>
        <label htmlFor={`${id}-md`} className={styles.fieldLabel}>{t('manualMdLabel')}</label>
        <textarea
          id={`${id}-md`}
          value={md}
          onChange={(e) => setMd(e.target.value)}
          placeholder={'---\nname: my-skill\ndescription: what it does\n---\n\n# Instructions…'}
          className={styles.manualArea}
          aria-invalid={false}
          data-testid="marketplace-manual-md"
        />
        {/* Always mounted and not live: focus moving into the flagged field reads it once. */}
        <p id={`${id}-empty`} className={`${styles.manualEmpty} sm-status-line`} data-testid="marketplace-manual-empty">
          {missing && t(missing.key)}
        </p>
        <div className={styles.manualRow}>
          <label htmlFor={`${id}-name`} className={styles.fieldLabel}>{t('manualNameLabel')}</label>
          <input
            id={`${id}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('namePlaceholder')}
            className={styles.manualName}
            data-testid="marketplace-manual-name"
          />
          <button
            type="button"
            {...pending.props(onInstall)}
            data-testid="marketplace-manual-install"
            className={`${styles.manualInstall} sm-btn sm-btn-solid sm-hit sm-pending`}
          >
            {t('manualInstall')}
          </button>
        </div>
      </div>
    </div>
  );
}

// MarketLoadMore —— the shared paged-list foot (admin/LoadMore): busy while a page loads, a repeat
// press ignored, and the next page also loads when the foot scrolls into view.
function MarketLoadMore({ hook }: { hook: AgentSkillsHook }) {
  const page = {
    hasMore: hook.hasMoreMarket, loadingMore: hook.loadingMoreMarket, loadMore: hook.loadMoreMarket,
  };
  return <LoadMore page={page} testid="marketplace-load-more" />;
}

function Intro() {
  const t = useTranslations('adminIntegrations.marketplaceTab');
  return (
    <p className={styles.intro}>
      {t.rich('intro', {
        ink: (chunks) => <span className={styles.introInk}>{chunks}</span>,
      })}
    </p>
  );
}

function SearchBar({ hook }: { hook: AgentSkillsHook }) {
  const t = useTranslations('adminIntegrations.marketplaceTab');
  // P-search: one shape for every search box — the shared PickerSearchField ("find" kicker + input).
  return (
    <search className={styles.searchRow}>
      <PickerSearchField
        value={hook.query} onChange={hook.setQuery}
        placeholder={t('searchPlaceholder')} testid="marketplace-search"
      />
      <SourceSegmented value={hook.source} onChange={hook.setSource} />
    </search>
  );
}

// SourceSegmented —— the source filter is a choice of one among three, so it is a radio group
// (native keyboard: arrows move, Tab leaves). It used to claim role=tab without tab behaviour.
function SourceSegmented({
  value, onChange,
}: { value: SourceFilter; onChange: (v: SourceFilter) => void }) {
  const t = useTranslations('adminIntegrations.marketplaceTab');
  return (
    <fieldset className={styles.segmented}>
      <legend className="sr-only">{t('sourceAriaLabel')}</legend>
      {SOURCES.map((s) => (
        <SourceSegmentBtn
          key={s.value}
          option={s}
          active={value === s.value}
          onClick={() => onChange(s.value)}
        />
      ))}
    </fieldset>
  );
}

function SourceSegmentBtn({
  option, active, onClick,
}: {
  option: { value: SourceFilter; label: string };
  active: boolean;
  onClick: () => void;
}) {
  const t = useTranslations('adminIntegrations.marketplaceTab');
  return (
    <label
      className={active ? styles.segmentBtnActive : styles.segmentBtn}
      data-testid={`marketplace-source-${option.value}`}
    >
      <input
        type="radio" name="marketplace-source" value={option.value}
        checked={active} onChange={onClick} className="sr-only"
      />
      {option.value === 'all' ? t('sourceAll') : option.label}
    </label>
  );
}

function ResultsGrid({ hook }: { hook: AgentSkillsHook }) {
  // install now throws → useAction handles it (success toast / failure report);
  // a failed install no longer just clears the spinner and pretends it worked.
  const run = useAction();
  const t = useTranslations('adminIntegrations.marketplaceTab');
  return hook.marketResults.length === 0 ? (
    <EmptyState query={hook.query} />
  ) : (
    <div className={styles.grid} data-testid="marketplace-grid">
      {hook.marketResults.map((m) => (
        <MarketplaceCard
          key={m.id}
          skill={m}
          installed={hook.installedNames.has(m.name)}
          installing={hook.installing === m.id}
          onInstall={() => { void run(() => hook.install(m), { key: `skill-install:${m.id}`, success: t('installedToast') }); }}
        />
      ))}
    </div>
  );
}

// A search names its words (the one no-match line); with no words the list is simply empty.
const EMPTY_KEY: Record<string, 'noMatch' | 'empty'> = { true: 'noMatch', false: 'empty' };

function EmptyState({ query }: { query: string }) {
  const t = useTranslations('adminIntegrations.marketplaceTab');
  return (
    <p className="sm-no-match py-4" data-testid="marketplace-empty">
      {t(EMPTY_KEY[String(query.trim() !== '')]!, { query })}
    </p>
  );
}

export type { Marketplace };
