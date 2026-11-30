// RoleWaypointsConfig —— F-A-7 **ghost-steering waypoints editor** on the role card. The
// whole waypoint mechanism (domain / role_waypoints table / ghost policy / freeze /
// visited-ledger) has long existed on the backend, and the admin API already round-trips
// `waypoints` — the owner just had nowhere to write it in the GUI, so every role on a real
// instance sat at `waypoints: []` and the ghost had nowhere to steer to. This adds the
// editor: add/edit/delete a waypoint (id + description + weight + terminal flag + evidence
// URIs), save → full write-back via roleUpdatePayload (other fields untouched), frozen into
// subsequent sessions. Pairs with the F-A-10 "require evidence" toggle.

import { useTranslations } from 'next-intl';
import { useCallback, useId, useState } from 'react';

import { CorpusScopePicker } from '@/components/admin/sections/corpus/CorpusScopePicker';
import { RoleSaveBtn } from '@/components/admin/sections/roles/RoleSaveBtn';
import { roleUpdatePayload, useRoles, type RoleView, type WaypointConfig } from '@/lib/admin/use-roles';
import { blankWaypoint, cleanWaypoints, parseEvidence } from '@/lib/admin/waypoints';
import { useActionState } from '@/lib/ui/use-action';
import { useFocusAfterRemoveOrAdd } from '@/lib/ui/focus-after-remove-or-add';

// Row —— a waypoint with a stable key, so a remove unmounts that row (and its typed evidence), not
// the last one; the testids stay by position.
type Row = { key: number; wp: WaypointConfig };
let rowSeq = 0;
const toRow = (wp: WaypointConfig): Row => ({ key: ++rowSeq, wp });

export function RoleWaypointsConfig({ role }: { role: RoleView }) {
  const t = useTranslations('adminAccess');
  const roles = useRoles();
  const [run, busy] = useActionState();
  const list = useId();
  const [rows, setRows] = useState<Row[]>(() => (role.waypoints ?? []).map(toRow));
  const wps = rows.map((r) => r.wp);
  const setField = useCallback((i: number, patch: Partial<WaypointConfig>) => {
    setRows((s) => s.map((r, j) => (j === i ? { ...r, wp: { ...r.wp, ...patch } } : r)));
  }, []);
  const remove = useCallback((i: number) => setRows((s) => s.filter((_, j) => j !== i)), []);
  const add = useCallback(() => setRows((s) => [...s, toRow(blankWaypoint())]), []);
  const onSave = useCallback(
    () => run(
      () => roles.updateRole(role.id, roleUpdatePayload(role, { waypoints: cleanWaypoints(wps) })),
      { key: `role-waypoints:${role.id}`, success: t('roles.toast.waypointsUpdated', { name: role.name }) },
    ),
    [role, roles, run, wps, t],
  );
  return (
    <div className="sm-adv-row">
      <span className="sm-adv-label">
        {t('roleWaypoints.label')}
      </span>
      {/* The body passes its tracks down (sm-adv-sub), so a waypoint's fields and the two
          actions each start on a column line. */}
      <div className="sm-adv-sub">
        <p className="sm-adv-help" data-testid="role-wp-help">
          {t('roleWaypoints.help')}
        </p>
        {rows.map((r, i) => (
          <WaypointRow key={r.key} list={list} idx={i} wp={r.wp} onField={setField} onRemove={remove} />
        ))}
        <AddBtn list={list} onAdd={add} />
        <RoleSaveBtn
          label={t('roleWaypoints.save', { name: role.name })}
          testid="role-wp-save"
          dirty={JSON.stringify(cleanWaypoints(wps)) !== JSON.stringify(cleanWaypoints(role.waypoints ?? []))}
          busy={busy}
          onSave={onSave}
        />
      </div>
    </div>
  );
}

function WaypointRow({
  list, idx, wp, onField, onRemove,
}: {
  list: string;
  idx: number;
  wp: WaypointConfig;
  onField: (i: number, patch: Partial<WaypointConfig>) => void;
  onRemove: (i: number) => void;
}) {
  const t = useTranslations('adminAccess');
  return (
    <div
      data-row={list}
      className="sm-adv-sub border-t border-(--color-rule) pt-2"
      data-testid={`role-wp-row-${idx}`}
    >
      <div className="sm-adv-sub">
        <WpField label={t('roleWaypoints.idLabel')} span="lg:col-span-3">
          <input
            type="text"
            className="sm-field-input sm-mono"
            value={wp.waypoint_id}
            onChange={(e) => onField(idx, { waypoint_id: e.target.value })}
            placeholder={t('roleWaypoints.idPlaceholder')}
            data-testid={`role-wp-id-${idx}`}
          />
        </WpField>
        <WpField label={t('roleWaypoints.descLabel')} span="lg:col-span-5">
          <input
            type="text"
            className="sm-field-input"
            value={wp.description}
            onChange={(e) => onField(idx, { description: e.target.value })}
            placeholder={t('roleWaypoints.descPlaceholder')}
            data-testid={`role-wp-desc-${idx}`}
          />
        </WpField>
      </div>
      <EvidenceField idx={idx} refs={wp.evidence_refs} onField={onField} />
      <WaypointMeta idx={idx} wp={wp} onField={onField} onRemove={onRemove} />
    </div>
  );
}

// EvidenceField —— the notes that back a waypoint: the same checkbox tree as the role's "what it
// can read", so the owner ticks notes instead of typing addresses. The list written out stays
// reachable under the tree, closed, for an address the tree has no row for. The waypoint's list is
// the one state; the typed text is kept only while it still says the same list (so a typed newline
// is not swallowed), and a tree tick or a removed row above shows the list again.
function EvidenceField({ idx, refs, onField }: {
  idx: number;
  refs: readonly string[];
  onField: (i: number, patch: Partial<WaypointConfig>) => void;
}) {
  const t = useTranslations('adminAccess');
  const [typed, setText] = useState(() => refs.join('\n'));
  const text = shownEvidence(typed, refs);
  const id = useId();
  const onText = (next: string) => {
    setText(next);
    onField(idx, { evidence_refs: parseEvidence(next) });
  };
  return (
    <fieldset className="col-span-full flex flex-col gap-2 m-0 p-0 border-0 min-w-0" data-testid={`role-wp-evidence-${idx}`}>
      <legend className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint) mb-1">
        {t('roleWaypoints.evidenceLabel')}
      </legend>
      <CorpusScopePicker
        value={refs}
        onChange={(next) => onText(next.join('\n'))}
        testid={`role-wp-evidence-tree-${idx}`}
      />
      <details>
        {/* The summary's visible words name the textarea (aria-labelledby), not a hidden copy. */}
        <summary id={`${id}-name`} className="sm-hit cursor-pointer mono text-meta text-(--color-faint) hover:text-(--color-ink)">
          <span className="sm-g-more">{t('roleCreate.corpusByHand')}</span>
        </summary>
        <textarea
          id={id} aria-labelledby={`${id}-name`}
          className="mt-2 w-full border border-(--color-muted) px-3 py-2 bg-(--color-paper) text-small font-mono min-h-24"
          value={text}
          placeholder={t('roleWaypoints.evidencePlaceholder')}
          onChange={(e) => onText(e.target.value)}
          spellCheck={false}
          data-testid={`role-wp-evidence-text-${idx}`}
        />
      </details>
    </fieldset>
  );
}

// shownEvidence —— the typed text while it parses to the waypoint's list; otherwise the list.
function shownEvidence(typed: string, refs: readonly string[]): string {
  return parseEvidence(typed).join('\n') === refs.join('\n') ? typed : refs.join('\n');
}

// WpField —— a waypoint field with its name above it (the placeholder alone vanished on typing).
function WpField({ label, span, children }: { label: string; span: string; children: React.ReactNode }) {
  return (
    <label className={`col-span-full flex flex-col gap-1 min-w-0 ${span}`}>
      <span className="mono text-meta tracking-[0.14em] uppercase text-(--color-faint)">{label}</span>
      {children}
    </label>
  );
}

function WaypointMeta({
  idx, wp, onField, onRemove,
}: {
  idx: number;
  wp: WaypointConfig;
  onField: (i: number, patch: Partial<WaypointConfig>) => void;
  onRemove: (i: number) => void;
}) {
  const t = useTranslations('adminAccess');
  // After the remove, focus goes to the next row's remove, else the previous one's, else ADD.
  const away = useFocusAfterRemoveOrAdd();
  return (
    <div className="sm-adv-sub items-end mono text-meta text-(--color-muted)">
      <label className="col-span-2 flex flex-col gap-1">
        <span className="tracking-[0.14em] uppercase text-(--color-faint)">
          {t('roleWaypoints.weightLabel')}
        </span>
        <input
          type="number"
          className="sm-field-input sm-mono sm-field-xs"
          value={wp.weight}
          onChange={(e) => onField(idx, { weight: Number(e.target.value) || 0 })}
          data-testid={`role-wp-weight-${idx}`}
        />
      </label>
      <label className="sm-hit col-span-2 flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={wp.is_terminal}
          onChange={(e) => onField(idx, { is_terminal: e.target.checked })}
          data-testid={`role-wp-terminal-${idx}`}
        />
        <span className="tracking-[0.14em] uppercase text-(--color-faint)">
          {t('roleWaypoints.terminalLabel')}
        </span>
      </label>
      <button
        type="button"
        ref={away.ref} data-remove=""
        onClick={() => { away.arm(); onRemove(idx); }}
        data-testid={`role-wp-remove-${idx}`}
        aria-label={`${t('roleWaypoints.remove')} ${wp.waypoint_id}`}
        className="sm-hit inline-flex items-center col-span-2 sm:col-start-11 lg:col-start-7 justify-self-end tracking-[0.14em] uppercase hover:text-(--color-accent)"
      >
        {t('roleWaypoints.remove')}
      </button>
    </div>
  );
}

function AddBtn({ list, onAdd }: { list: string; onAdd: () => void }) {
  const t = useTranslations('adminAccess');
  return (
    <button
      type="button"
      data-add={list}
      onClick={onAdd}
      data-testid="role-wp-add"
      className="sm-adv-action col-span-full sm:col-span-3 lg:col-span-2"
    >
      {t('roleWaypoints.add')}
    </button>
  );
}
