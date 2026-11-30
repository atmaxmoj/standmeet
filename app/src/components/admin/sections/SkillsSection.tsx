// SkillsSection —— /admin/skills. **The single entry point to the owner's skill registry.**
//
// This used to be two pages: /admin/skills (this CRUD list) + /admin/agent-skills (MY SKILLS +
// MARKETPLACE). But they're **the same registry**: use-agent-skills's installed comes straight
// from use-skills, and marketplace install writes to the same backend table. One concept, one
// dataset, two top-level entry points, two nearly-identically-named sidebar labels — the owner
// had to manage the same batch of things in two places, with no clue in the UI that they were the
// same batch. That's rot (rot-D1); now it's merged into one tab page.
//
//   tab "my skills" —— this registry: hand-built + installed from marketplace (SkillCard already
//   distinguishes by is_builtin).
//   tab "marketplace" —— search + install from GitHub anthropics/skills + SkillsMP. After install
//   → switches back to my skills.
//
// Removed: the `/admin/agent-skills` gate (now redirects here) + its InstalledCard (a weaker
// duplicate render of SkillCard, whose "updates available" banner was never implemented); and
// the skill heatmap that used to claim "corpus-inferred" here (**it was fabricated** — heat =
// list index, the rot-A1 class) + the dead "rebuild" button with no onClick (rot-G1).
// Real corpus heat needs a real endpoint — see docs/real-env-verification/items/skill-corpus-heat.md.

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Btn } from '@/components/admin/atoms/Btn';
import { ConfirmDelete } from '@/components/admin/atoms/ConfirmDelete';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { ListPane } from '@/components/admin/ListPane';
import { MarketplaceTab } from '@/components/admin/sections/agent-skills/MarketplaceTab';
import { SkillsTabs, type SkillsTab } from '@/components/admin/sections/skills/SkillsTabs';
import { SkillCreateModal } from '@/components/admin/sections/skills/SkillCreateModal';
import { Toggle } from '@/components/atoms/Toggle';
import { useAgentSkills } from '@/lib/admin/use-agent-skills';
import { useSkills, type SkillsHook, type SkillView } from '@/lib/admin/use-skills';
import { useAction } from '@/lib/ui/use-action';
import { useReportError } from '@/lib/ui/use-report-error';
import { useEffectErrorToast } from '@/lib/ui/toast';

// supplierLabel was removed (F-F-4): it hand-mapped supplier rows to 'Calendar' / 'Email' so
// the client could compute the `needs − connected` difference itself. That was a **third name**
// for the same thing (dep name `smtp` / supplier seam `mail` / `Email` here), and both
// halves needed for the difference already lived on the server. The server now answers directly
// which suppliers a card is still missing, and the card just renders it.
export function SkillsSection() {
  const skills = useSkills();
  const agent = useAgentSkills();
  const t = useTranslations('adminIntegrations.skills');
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<SkillsTab>('installed');
  useEffectErrorToast(skills.error);
  // install complete → switches back to my skills, so the owner watches the new skill land in the list.
  useEffect(() => { (agent.lastInstalledAt > 0) && setTab('installed'); }, [agent.lastInstalledAt]);
  const count = skills.status === 'ready' ? t('trackedCount', { count: skills.skills.length }) : '';
  // The root div is the section's subgrid (columns 3–12); a skill is a subgrid row under a rule.
  return (
    <div>
      <SectionHeader
        kicker={t('kicker')}
        slug="skills"
        count={count}
        action={<Btn kind="solid" onClick={() => setCreating(true)}>{t('new')}</Btn>}
      />
      {/* The tabs are their own row under the header: one flex run that starts on the first
          column line, instead of floating beside the "new" button. */}
      <div className="mb-6">
        <SkillsTabs tab={tab} setTab={setTab} />
      </div>
      <SkillsBody tab={tab} skills={skills} agent={agent} />
      {creating && (
        <SkillCreateModal onClose={() => setCreating(false)} onCreate={skills.createSkill} />
      )}
    </div>
  );
}

const SUB = 'col-span-full grid grid-cols-subgrid';

// SkillsBody —— my skills (this registry's CRUD list) or marketplace (search + install).
function SkillsBody({
  tab, skills, agent,
}: {
  tab: SkillsTab; skills: SkillsHook;
  agent: ReturnType<typeof useAgentSkills>;
}) {
  return tab === 'marketplace'
    ? <MarketplaceTab hook={agent} />
    : <PersonaSkillsBlock hook={skills} />;
}

// ─── my skills: this registry's CRUD list ─────────────────────

function PersonaSkillsBlock({ hook }: { hook: SkillsHook }) {
  return (
    <ListPane status={hook.status} count={hook.skills.length} empty={<SkillsEmpty />}>
      <PersonaList hook={hook} />
    </ListPane>
  );
}

function PersonaList({ hook }: { hook: SkillsHook }) {
  return (
    <ul className={`${SUB} list-none p-0 m-0 border-b border-(--color-rule)`} data-testid="skill-list">
      {hook.skills.map((s) => (
        <li key={s.id} data-row="skill"data-testid={`skill-row-${s.name}`} className={SUB}>
          <SkillCard skill={s} onDelete={hook.deleteSkill} onToggle={hook.toggleSkill} />
        </li>
      ))}
    </ul>
  );
}

function SkillsEmpty() {
  const t = useTranslations('adminIntegrations.skills');
  return (
    <p className="font-serif text-body italic text-(--color-muted)" data-testid="skill-list">
      {t('personaEmpty')}
    </p>
  );
}

interface SkillCardProps {
  skill: SkillView;
  onDelete: (id: string) => Promise<void>;
  onToggle: (id: string, enabled: boolean) => Promise<void>;
}

// An off skill is never dimmed (P-switch): the switch and its state word carry "off".
function SkillCard({ skill, onDelete, onToggle }: SkillCardProps) {
  return (
    <div className={`${SUB} gap-y-2 py-4 border-t border-(--color-rule)`}>
      <SkillHead skill={skill} onToggle={onToggle} />
      {skill.description && (
        <p className="col-span-full lg:col-span-7 font-serif text-small text-(--color-muted)">{skill.description}</p>
      )}
      <SkillPromptDetails skill={skill} />
      {!skill.is_builtin && <SkillDeleteRow skill={skill} onDelete={onDelete} />}
    </div>
  );
}

function SkillHead({
  skill, onToggle,
}: { skill: SkillView; onToggle: (id: string, enabled: boolean) => Promise<void> }) {
  const t = useTranslations('adminIntegrations.skills');
  return (
    <div className={`${SUB} items-baseline gap-y-1`}>
      <span id={skillNameId(skill)} className="col-span-full sm:col-span-6 font-serif text-lead text-(--color-ink) min-w-0">{skill.name}</span>
      {skill.is_builtin && (
        <span
          className="col-span-3 sm:col-span-2 mono text-meta tracking-[0.14em] uppercase text-(--color-muted)"
          data-testid="skill-builtin-badge"
        >
          {t('builtin')}
        </span>
      )}
      <SkillToggle skill={skill} onToggle={onToggle} />
    </div>
  );
}

function SkillToggle({
  skill, onToggle,
}: { skill: SkillView; onToggle: (id: string, enabled: boolean) => Promise<void> }) {
  const report = useReportError();
  const t = useTranslations('adminIntegrations.skills');
  // A switch named by the skill's visible name (aria-labelledby); aria-checked carries on/off. The
  // returned promise keeps it aria-busy until the server answers. No success toast: the knob moving
  // is the feedback; a failure reports so the owner knows it didn't take. The state word repeats
  // aria-checked, so it is aria-hidden.
  return (
    <span className="col-span-3 col-start-4 sm:col-span-2 sm:col-start-11 lg:col-start-9 justify-self-end inline-flex items-center gap-2">
      <Toggle
        on={skill.enabled}
        labelledBy={skillNameId(skill)}
        testid={`skill-toggle-${skill.name}`}
        onToggle={() => onToggle(skill.id, !skill.enabled).catch(report)}
      />
      <span aria-hidden className="mono text-meta text-(--color-muted)">{skill.enabled ? t('toggleOn') : t('toggleOff')}</span>
    </span>
  );
}

function skillNameId(skill: SkillView): string {
  return `skill-name-${skill.id}`;
}

// The summary repeats on every card, so its name adds the skill's name after the visible words.
function SkillPromptDetails({ skill }: { skill: SkillView }) {
  const t = useTranslations('adminIntegrations.skills');
  const selfId = `skill-prompt-${skill.id}`;
  return (
    <details className="col-span-full mono text-meta text-(--color-faint)">
      <summary id={selfId} aria-labelledby={`${selfId} ${skillNameId(skill)}`} className="sm-hit cursor-pointer hover:text-(--color-ink)"><span className="sm-g-more">{t('showPrompt')}</span></summary>
      <pre className="whitespace-pre-wrap mt-2 pt-2 border-t border-(--color-rule) text-(--color-ink)">
        {skill.prompt}
      </pre>
    </details>
  );
}

function SkillDeleteRow({
  skill, onDelete,
}: { skill: SkillView; onDelete: (id: string) => Promise<void> }) {
  const run = useAction();
  const t = useTranslations('adminIntegrations.skills');
  // delete cannot be undone (no trash) → it asks in place first; run wraps up both success toast
  // and failure report.
  const handleDelete = useCallback(
    () => run(() => onDelete(skill.id), { success: t('deletedToast', { name: skill.name }) }),
    [onDelete, skill.id, skill.name, run, t],
  );
  return (
    <div className="col-span-full flex justify-end">
      <ConfirmDelete
        label={t('delete')} name={skill.name} testId={`skill-delete-${skill.name}`}
        onConfirm={handleDelete}
      />
    </div>
  );
}
