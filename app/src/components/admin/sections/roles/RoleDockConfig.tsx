// RoleDockConfig —— #109/#110 chat dock button config on the role card. Two fixed button
// slots (= two chat positions); each slot = block dropdown (label passes through the
// MCP title) + trigger-phrase input. Save → updateRole writes dock_buttons back in full,
// frozen into subsequent sessions. An empty slot (no block chosen) is dropped on save.

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { RoleSaveBtn } from '@/components/admin/sections/roles/RoleSaveBtn';
import { focusOrSay } from '@/lib/ui/announce';
import { SelectField } from '@/components/atoms/SelectField';
import { useBlocks, type BlockRow } from '@/lib/admin/use-blocks';
import {
  roleUpdatePayload, useRoles, type DockButtonConfig, type RoleView,
} from '@/lib/admin/use-roles';
import { useActionState } from '@/lib/ui/use-action';

type Slot = { block_id: string; trigger: string };

// DOCK_INELIGIBLE —— a dock button is a **visitor action** (clicking it sends the trigger
// as a visitor message); grounding / agent-internal blocks are not actions a visitor
// can "do", so they must never show up in the dock dropdown (F-A-8). `corpus.retrieval` is
// the agent's own retrieval tool — turning it into a button would rebuild the CorpusSearchBox
// that F-A-2 removed (violates the "a chat, not a page, never quote corpus verbatim" thesis).
// Filtering at the **dropdown source** makes this violation structurally unclickable, not
// merely unclicked. New grounding blocks should be added here.
const DOCK_INELIGIBLE = new Set(['corpus.retrieval']);

export function RoleDockConfig({ role }: { role: RoleView }) {
  const t = useTranslations('adminAccess');
  const blocks = useBlocks();
  const roles = useRoles();
  const [run, busy] = useActionState();
  // No other component on /admin/roles loads the block list; the dropdown depends on this.
  const ensureBlocks = blocks.ensureLoaded;
  useEffect(() => { void ensureBlocks(); }, [ensureBlocks]);
  const [slots, setSlots] = useState<Slot[]>(() => seedSlots(role.dock_buttons));
  const setSlot = useCallback((i: number, patch: Partial<Slot>) => {
    setSlots((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  }, []);
  const baseId = useId();
  // tried —— a save was pressed while a slot had a button but no line: that line says so under
  // itself and takes focus (the backend would refuse it with a generic "refused").
  const [tried, setTried] = useState(false);
  const missing = slots.findIndex(needsLine);
  const save = useCallback(
    () => run(
      // A saved dock has nothing flagged: the next edit starts clean (tried is not left set).
      () => roles.updateRole(role.id, roleUpdatePayload(role, {
        dock_buttons: slotsToButtons(slots),
      })).then(() => { setTried(false); }),
      { key: `role-dock:${role.id}`, success: t('roles.toast.dockUpdated', { name: role.name }) },
    ),
    [role, roles, run, slots, t],
  );
  const onSave = () => Promise.resolve(
    missing < 0 ? save() : flagLine(setTried, `${baseId}-trigger-${missing}`),
  ).then(() => undefined);
  const options = blocks.rows.filter((r) => r.title && !DOCK_INELIGIBLE.has(r.id));
  return (
    <div className="sm-adv-row">
      <span className="sm-adv-label">
        {t('roleDock.label')}
      </span>
      <div className="flex flex-col gap-2 min-w-0">
        <p className="sm-adv-help" data-testid="role-dock-help">
          {t('roleDock.help')}
        </p>
        {slots.map((slot, i) => (
          <DockSlotRow key={i} idx={i} slot={slot} options={options} onSlot={setSlot}
            triggerId={`${baseId}-trigger-${i}`} flagged={tried && needsLine(slot)} />
        ))}
        <RoleSaveBtn
          label={t('roleDock.save', { name: role.name })}
          testid="role-dock-save"
          dirty={JSON.stringify(slotsToButtons(slots)) !== JSON.stringify(slotsToButtons(seedSlots(role.dock_buttons)))}
          busy={busy}
          onSave={onSave}
        />
      </div>
    </div>
  );
}

function DockSlotRow({
  idx, slot, options, onSlot, triggerId, flagged,
}: {
  idx: number;
  slot: Slot;
  options: readonly BlockRow[];
  onSlot: (i: number, patch: Partial<Slot>) => void;
  triggerId: string;
  flagged: boolean;
}) {
  const t = useTranslations('adminAccess');
  const id = useId();
  const reasonId = `${triggerId}-reason`;
  return (
    // Stacked, not side-by-side (UX-49): side-by-side left the input too narrow, so the
    // card's right edge clipped the placeholder to `trigger phrase (e.g. s` — **the clipped
    // part is the only concrete example of what to write**. The help text above explains
    // the concept of a trigger phrase, but only that example shows the actual shape.
    // The copy isn't too long; the layout just didn't give it enough room — stacking the
    // input gives it the whole card width.
    <div className="flex flex-col gap-2">
      <label htmlFor={`${id}-cap`} className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
        {t('roleDock.capLabel', { n: idx + 1 })}
      </label>
      <SelectField
        id={`${id}-cap`}
        className="w-full"
        mono
        value={slot.block_id}
        onChange={(e) => onSlot(idx, { block_id: e.target.value })}
        testid={`role-dock-cap-${idx}`}
      >
        <option value="">{t('common.noneDash')}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.title}</option>
        ))}
      </SelectField>
      <label htmlFor={triggerId} className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">
        {t('roleDock.triggerLabel', { n: idx + 1 })}
      </label>
      <input
        id={triggerId}
        type="text"
        className="sm-field-input min-w-0"
        value={slot.trigger}
        onChange={(e) => onSlot(idx, { trigger: e.target.value })}
        placeholder={t('roleDock.triggerPlaceholder')}
        {...lineAria(flagged, reasonId)}
        data-testid={`role-dock-trigger-${idx}`}
      />
      <FieldReason id={reasonId} text={flagged ? t('roleDock.triggerNeeded', { none: t('common.noneDash') }) : null} />
    </div>
  );
}

// seedSlots —— lay the role's existing dock_buttons into the two fixed slots (pad with
// empty slots if fewer).
function seedSlots(buttons: readonly DockButtonConfig[] | undefined): Slot[] {
  const got = buttons ?? [];
  return [0, 1].map((i) => slotFrom(got[i]));
}

function slotFrom(b: DockButtonConfig | undefined): Slot {
  return b
    ? { block_id: b.block_id, trigger: b.trigger }
    : { block_id: '', trigger: '' };
}

// lineAria —— a flagged line is invalid and described by its reason.
function lineAria(flagged: boolean, reasonId: string): { 'aria-invalid'?: true; 'aria-describedby'?: string } {
  return flagged ? { 'aria-invalid': true, 'aria-describedby': reasonId } : {};
}

// needsLine —— a slot with a button chosen but no line to send: the backend refuses it.
function needsLine(s: Slot): boolean {
  return s.block_id !== '' && s.trigger.trim() === '';
}

// flagLine —— mark the press, then move focus to the line that is missing once its reason has
// rendered (focusOrSay reads the reason when focus was already there).
function flagLine(setTried: (v: boolean) => void, fieldId: string): void {
  setTried(true);
  requestAnimationFrame(() => focusOrSay(document.getElementById(fieldId), `${fieldId}-reason`));
}

// slotsToButtons —— keep only slots with a block chosen (empty slots dropped).
function slotsToButtons(slots: readonly Slot[]): DockButtonConfig[] {
  return slots
    .filter((s) => s.block_id !== '')
    .map((s) => ({ block_id: s.block_id, trigger: s.trigger }));
}

