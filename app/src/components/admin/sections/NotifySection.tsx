// NotifySection —— /admin/notify. When something happens (someone starts talking through a code, a
// microsite's data changes), send a card: by email, to a webhook endpoint, or to the owner's own
// chat on Telegram. Linking a chat is done here too: the page shows a code, the owner sends it to
// the bot (docs/design/notify-rules-and-live-transcript.md). Decisions live in use-notify; this file
// places strings.

'use client';

import { useCallback, useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane } from '@/components/admin/ListPane';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { DangerConfirm } from '@/components/admin/sections/corpus/DangerConfirm';
import { useRequiredGate } from '@/components/admin/sections/focus-field';
import { SelectField } from '@/components/atoms/SelectField';
import { Toggle } from '@/components/atoms/Toggle';
import {
  EMPTY_DRAFT, channelOptions, filtersByCode, notifyStore, ruleSummary, useNotify,
  type NotifyHook, type Rule, type RuleDraft,
} from '@/lib/admin/use-notify';
import { DANGER_ACTION_CLASS } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useEffectErrorToast } from '@/lib/ui/toast';
import { useAction, useActionState } from '@/lib/ui/use-action';
import { usePending } from '@/lib/ui/use-pending';

// The alerts page's words, all from the adminShell.notify catalog.
function usePlainWords(): (k: string, v?: Record<string, string>) => string {
  const t = useTranslations('adminShell.notify');
  return (k, v) => t(k, v);
}

// An event's description, without the field names in brackets ("(data.code_id)") that are for
// developers; the raw id when there is no description.
function eventWords(description: string, type: string): string {
  return description.replace(/\s*\([^)]*\)/g, '') || type;
}

const FORM_LABEL = 'lg:col-span-2';
const FORM_CONTROL = 'lg:col-span-5';

export function NotifySection() {
  const t = usePlainWords();
  const hook = useNotify();
  useEffectErrorToast(hook.error);
  return (
    // One root, not a fragment: the shell makes each of its children a subgrid. The classes are in
    // app/grid-visits.css; the columns each part takes are said here.
    <div>
      <SectionHeader kicker={t('kicker')} slug="notify" />
      <p className="sm-notify-intro lg:col-span-7">{t('intro')}</p>
      <ChatsPanel hook={hook} />
      <AdminSectionHead className="sm-notify-head">{t('rulesHeading')}</AdminSectionHead>
      <RuleForm hook={hook} />
      <ListPane
        status={hook.rules.status}
        count={hook.rules.data.length}
        empty={<p className="sm-notify-empty lg:col-span-7 mt-4">{t('empty')}</p>}
      >
        <ul className="sm-notify-list mt-4">
          {hook.rules.data.map((r) => <RuleRow key={r.id} rule={r} hook={hook} />)}
        </ul>
      </ListPane>
    </div>
  );
}

function ChatsPanel({ hook }: { hook: NotifyHook }) {
  const t = usePlainWords();
  const run = useAction();
  const linking = usePending();
  return (
    <div className="sm-notify-box">
      <AdminSectionHead>{t('chatsHeading')}</AdminSectionHead>
      <p className="sm-notify-help lg:col-span-7">{t('chatsHelp')}</p>
      {/* A linked chat. Columns: the platform 3–4, its state 5–6, unlink ending on 12. */}
      <ul className="sm-notify-list">
        {hook.links.map((l) => (
          <li key={l.id} data-row="notify-chat" className="sm-notify-row">
            <span className="sm-notify-mono lg:col-span-2">{l.platform}</span>
            <span data-testid="notify-im-status" className="sm-notify-status lg:col-span-2">
              {l.linked ? t('linked') : t('waiting')}
            </span>
            <span className="lg:col-span-6 lg:justify-self-end">
              <AskFirstButton
                label={t('unlink')} name={l.platform} testId={`notify-im-unlink-${l.id}`}
                title={t('unlinkTitle', { platform: l.platform })} body={t('unlinkBody')}
                onConfirm={() => run(() => notifyStore.getState().unlinkIM(l.id))}
              />
            </span>
          </li>
        ))}
      </ul>
      {hook.pairing !== null && (
        <div className="sm-notify-pairing lg:col-span-7">
          <code data-testid="notify-im-pairing-code" className="sm-notify-code">{hook.pairing}</code>
          <p data-testid="notify-im-instructions" className="sm-notify-help">
            {t('pairInstructions', { command: `/pair ${hook.pairing}` })}
          </p>
        </div>
      )}
      <div>
        <button type="button" data-testid="notify-im-link" className="sm-pending sm-btn sm-btn-outline sm-btn-sm" {...linking.props(() => run(() => notifyStore.getState().linkIM(), { key: 'notify-im-link' }))}>
          {t('linkTelegram')}
        </button>
      </div>
    </div>
  );
}

// RuleForm —— 'returned' is closed after the editor was open: the remounted "new rule" button takes
// focus back (autoFocus), so focus does not fall to <body> when the editor unmounts.
type FormState = 'closed' | 'open' | 'returned';

function RuleForm({ hook }: { hook: NotifyHook }) {
  const t = usePlainWords();
  const [state, setState] = useState<FormState>('closed');
  return state === 'open' ? <RuleEditor hook={hook} onDone={() => setState('returned')} /> : (
    <div>
      <button type="button" data-testid="notify-rule-new" className="sm-btn sm-btn-solid sm-btn-sm" autoFocus={state === 'returned'} onClick={() => setState('open')}>
        {t('newRule')}
      </button>
    </div>
  );
}

// RULE_REASON_ID —— the editor's reason line; a press with no event lists it on the event select.
const RULE_REASON_ID = 'notify-rule-reason';

function RuleEditor({ hook, onDone }: { hook: NotifyHook; onDone: () => void }) {
  const t = usePlainWords();
  const [run, busy] = useActionState();
  const saving = usePending(busy);
  const cardHelpId = useId();
  const [draft, setDraft] = useState<RuleDraft>(EMPTY_DRAFT);
  const { missing, gate } = useRequiredGate(RULE_REASON_ID);
  const put = (p: Partial<RuleDraft>) => setDraft((d) => ({ ...d, ...p }));
  // onDone (which closes the editor) runs only after the create succeeds.
  const create = useCallback(() => void run(async () => {
    await notifyStore.getState().createRule(draft, hook.types);
    onDone();
  }, { key: 'notify-rule-create' }), [run, draft, hook.types, onDone]);
  // The button stays enabled: a press with no event says why, flags the select and focuses it.
  const save = () => gate([{ key: 'needEvent', testid: 'notify-rule-event', value: draft.eventType }], create);
  return (
    // A form row. Columns: the label 3–4, the control 5–9, the hint 10–12.
    <div className="sm-notify-box">
      <label className="sm-notify-field">
        <span className={`sm-notify-label ${FORM_LABEL}`}>{t('event')}</span>
        {/* Focus lands here when the editor opens, so it does not fall to <body>. */}
        <SelectField className={FORM_CONTROL} testid="notify-rule-event" mono autoFocus value={draft.eventType} onChange={(e) => put({ eventType: e.target.value, filterValue: '' })}>
          <option value="">{t('chooseEvent')}</option>
          {hook.types.map((ty) => <option key={ty.type} value={ty.type}>{eventWords(ty.description, ty.type)}</option>)}
        </SelectField>
      </label>
      {filtersByCode(hook.types, draft.eventType) && (
        <label className="sm-notify-field">
          <span className={`sm-notify-label ${FORM_LABEL}`}>{t('onlyCode')}</span>
          <SelectField className={FORM_CONTROL} testid="notify-rule-code" mono value={draft.filterValue} onChange={(e) => put({ filterValue: e.target.value })}>
            <option value="">{t('anyCode')}</option>
            {hook.codes.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </SelectField>
        </label>
      )}
      <label className="sm-notify-check sm-hit items-center lg:col-span-5 lg:col-start-3">
        <input type="checkbox" data-testid="notify-rule-first-only" checked={draft.firstOnly} onChange={(e) => put({ firstOnly: e.target.checked })} />
        <span>{t('firstOnly')}</span>
      </label>
      <label className="sm-notify-field">
        <span className={`sm-notify-label ${FORM_LABEL}`}>{t('sendTo')}</span>
        <SelectField className={FORM_CONTROL} testid="notify-rule-channel" value={draft.channel} onChange={(e) => put({ channel: e.target.value })}>
          {channelOptions(hook.links, hook.endpoints, t('email')).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </SelectField>
      </label>
      {/* A div, not a label: the hint stays out of the field's accessible name; the field points
          at it with aria-describedby. The label wraps only the name and the input. */}
      <div className="sm-notify-field">
        <label className={`sm-notify-label ${FORM_LABEL}`} htmlFor={`${cardHelpId}-input`}>{t('card')}</label>
        <input id={`${cardHelpId}-input`} data-testid="notify-rule-template" aria-describedby={cardHelpId} className={`sm-field-input ${FORM_CONTROL}`} value={draft.template} placeholder={t('cardPlaceholder')} onChange={(e) => put({ template: e.target.value })} />
        <span id={cardHelpId} className="sm-notify-help lg:col-span-3">{t('cardHelp')}</span>
      </div>
      <div className="lg:col-span-5 lg:col-start-3 flex items-center gap-4">
        <button type="button" data-testid="notify-rule-save" className="sm-pending sm-btn sm-btn-solid sm-btn-sm" {...saving.props(save)}>
          {t('save')}
        </button>
        <button type="button" data-testid="notify-rule-cancel" className="sm-btn sm-btn-outline sm-btn-sm" onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
      <p id={RULE_REASON_ID} data-testid="notify-rule-reason" className="mono text-meta text-(--color-accent) lg:col-span-7 lg:col-start-3">
        {missing === null ? null : t(missing.key)}
      </p>
    </div>
  );
}

function RuleRow({ rule, hook }: { rule: Rule; hook: NotifyHook }) {
  const t = usePlainWords();
  const run = useAction();
  const v = ruleSummary(rule, hook.codes, hook.links, hook.endpoints);
  const s = notifyStore.getState;
  return (
    // Columns: what it watches + its switch 3–5, which code 6–7, first-only 8, where it sends 9–10,
    // delete ending on 12; the card's words start back on column 3.
    <li data-row="notify-rule" data-testid="notify-rule-row" data-enabled={rule.enabled} className="sm-notify-row">
      {/* P-switch: the name on the left, the switch right after it; aria-checked carries on/off. */}
      <span className="lg:col-span-3 flex items-center gap-3">
        <span id={`notify-rule-name-${rule.id}`} className="font-serif text-small text-(--color-ink)">{v.watches}</span>
        <Toggle
          on={rule.enabled} labelledBy={`notify-rule-name-${rule.id}`} testid={`notify-rule-toggle-${rule.id}`}
          onToggle={() => run(() => s().setEnabled(rule.id, !rule.enabled), { key: `notify-toggle:${rule.id}` })}
        />
      </span>
      <span className="sm-notify-mono lg:col-span-2">{v.keeps}</span>
      <span className="sm-notify-status lg:col-span-1">{rule.first_only ? t('firstOnlyShort') : ''}</span>
      {/* The → (sm-g-next) has empty alt text; a screen reader hears "sends to" in its place. */}
      <span className="sm-notify-mono lg:col-span-2"><span className="sm-g-next"><span className="sr-only">{t('sendsTo')}</span></span> {v.to}</span>
      <span className="lg:col-span-2 lg:justify-self-end flex items-center gap-4">
        <AskFirstButton
          label={t('delete')} name={v.watches} testId={`notify-rule-delete-${rule.id}`}
          title={t('deleteRuleTitle')} body={t('deleteRuleBody', { watches: v.watches, to: v.to })}
          onConfirm={() => run(() => s().removeRule(rule.id))}
        />
      </span>
      <span className="sm-notify-template lg:col-span-7">{rule.template}</span>
    </li>
  );
}

// AskFirstButton —— a delete or unlink here cannot be undone (no trash), so it asks first. "pause"
// is the undoable way to quiet an alert, and the confirm says so. Once the row is gone, focus goes to
// the next row's same button (focus-after-remove).
function AskFirstButton({ label, name, title, body, testId, onConfirm }: {
  label: string; name: string; title: string; body: string; testId: string; onConfirm: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const away = useFocusAfterRemove();
  const confirm = () => {
    away.arm();
    return onConfirm().then(() => setAsking(false));
  };
  return (
    <>
      <button type="button" ref={away.ref} data-remove="" className={DANGER_ACTION_CLASS} aria-label={`${label}: ${name}`} onClick={() => setAsking(true)} data-testid={testId}>
        {label}
      </button>
      {asking && (
        <DangerConfirm
          title={title} body={body} confirmLabel={label} testId={`${testId}-confirm`}
          onConfirm={confirm} onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
