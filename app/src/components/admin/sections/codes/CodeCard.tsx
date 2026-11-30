// CodeCard — list card for the Codes section.
// Top: label + status pill; below: scope chips + suggested questions + QR tile.

import { CodeCorpusConfig } from '@/components/admin/sections/codes/CodeCorpusConfig';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef } from 'react';

import { CodeBundleBlock } from '@/components/admin/sections/codes/CodeBundleBlock';

import { ChangeCodeBtn } from '@/components/admin/sections/codes/CodeChangeControl';

import { Btn } from '@/components/admin/atoms/Btn';
import { MetaPair } from '@/components/admin/atoms/MetaPair';
import { QRCode } from '@/components/admin/atoms/QRCode';
import { GhostEvidenceCol } from '@/components/admin/sections/codes/CodeCardGhost';
import { MembersBlock } from '@/components/admin/sections/codes/MembersBlock';
import { SelectField } from '@/components/atoms/SelectField';
import { buildShareLink } from '@/lib/admin/code-share';
import { usePrompts, type PromptView } from '@/lib/admin/use-prompts';
import { useAction } from '@/lib/ui/use-action';
import { DANGER_ACTION_CLASS } from '@/lib/ui/danger-action';
import { planFocusAfterRemove } from '@/lib/ui/focus-after-remove';

import { CODE_MUTATIONS, useExpiryLabel, type CodeView } from '@/lib/admin/use-codes';
import { useMicrositeOptions } from '@/lib/admin/use-microsites';

type Props = {
  code: CodeView;
  onEdit: (c: CodeView) => void;
  onPreview: (c: CodeView) => void;
  onShowQR: (c: CodeView) => void;
  onRevoke: (c: CodeView) => void;
};

type Translator = ReturnType<typeof useTranslations>;

// A revoked code card **must recede visually** (UX-88). This page answers "who can get in
// right now" — and 7 of 13 cards here are already revoked. Before this change they were just
// as visually loud as live codes: same title weight, same QR code, same quota bar, differing
// only by one small word. The eye couldn't tell which cards still counted on a single screen.
//
// What recedes is **visual weight**, not content: owner must still be able to inspect what an
// old code once granted (so this never collapses or hides the card). The text turns solid faint
// rather than see-through (no opacity on text); the revoked tag still names the state.
const DEAD_CARD = 'text-(--color-faint) **:text-(--color-faint)';

// A two-column cell of the card's body.
const PAIR = 'col-span-full sm:col-span-6 lg:col-span-2';

export function CodeCard({ code, onEdit, onPreview, onShowQR, onRevoke }: Props) {
  const t = useTranslations('adminAccess.codeCard');
  const link = buildShareLink(code.code);
  const dead = code.status !== 'active';
  return (
    // One code is one block across the content's columns, opened by a rule — not a padded box: a
    // box's padding would start every label inside it off the column line. Each row inside is a
    // subgrid, so a label, its value and the row's action each sit on a line.
    <article
      className={`col-span-full grid grid-cols-subgrid gap-y-5 border-t border-(--color-ink) py-6${dead ? ` ${DEAD_CARD}` : ''}`}
      data-testid={`code-card-${code.code}`}
    >
      <CodeCardHeader code={code} onEdit={onEdit} onPreview={onPreview} onRevoke={onRevoke} />
      <CodeCardBody code={code} onShowQR={onShowQR} />
      <CodeCardFooter code={code} link={link} />
      {/* In view: who, how many, until when, what it can read. Everything else waits here. */}
      <details className="col-span-full grid grid-cols-subgrid sm-code-card-more">
        <summary className="sm-code-more-summary col-span-full"><span className="sm-g-more">{t('more')}</span></summary>
        <div className="col-span-full grid grid-cols-subgrid gap-y-5 pt-5">
          <GhostEvidenceCol code={code} />
          <PromptCol code={code} />
          <OpensCol code={code} />
          <CodeBundleBlock code={code} />
          <CodeCorpusConfig codeID={code.id} codeLabel={code.code} />
        </div>
      </details>
    </article>
  );
}

type HeaderProps = {
  code: CodeView;
  onEdit: (c: CodeView) => void;
  onPreview: (c: CodeView) => void;
  onRevoke: (c: CodeView) => void;
};

function CodeCardHeader({ code, onEdit, onPreview, onRevoke }: HeaderProps) {
  return (
    // Columns: name 3–6, status 7–8, actions ending on 12.
    // The state is said once, on the row above; the card does not repeat it in another word.
    <div className="col-span-full grid grid-cols-subgrid gap-y-2 lg:items-baseline">
      <CodeCardTitle code={code} />
      <CodeCardActions code={code} onEdit={onEdit} onPreview={onPreview} onRevoke={onRevoke} />
    </div>
  );
}

function CodeCardActions({ code, onEdit, onPreview, onRevoke }: HeaderProps) {
  const t = useTranslations('adminAccess');
  return (
    // Columns 7–12 on one line, starting on column 7's line, so the first word ("preview") starts
    // on a column line (pushed right, it sat between lines). On a phone they may wrap; there the
    // row is the whole width.
    <div className="col-span-full lg:col-span-6 flex flex-wrap lg:flex-nowrap items-center gap-x-6 gap-y-2">
      <Btn size="sm" kind="ghost" onClick={() => onPreview(code)}>{t('codeCard.preview')}</Btn>
      <Btn size="sm" kind="outline" onClick={() => onEdit(code)}>{t('codeCard.edit')}</Btn>
      <ChangeCodeBtn code={code} />
      <RevokeBtn code={code} onRevoke={onRevoke} />
    </div>
  );
}


// The code's one "turn off". onRevoke asks first (CodesSection's RevokeConfirm): it cannot be undone.
function RevokeBtn({ code, onRevoke }: { code: CodeView; onRevoke: (c: CodeView) => void }) {
  return code.status === 'active' ? <RevokeControl code={code} onRevoke={onRevoke} /> : null;
}

// RevokeControl —— its own component, so it unmounts the moment the code turns off. The confirm
// closes before the revoke runs, so focus is back here; when this button leaves, focus goes to a
// control in the same code row (its name toggle), else the next or previous row's, else a heading.
function RevokeControl({ code, onRevoke }: { code: CodeView; onRevoke: (c: CodeView) => void }) {
  const t = useTranslations('adminAccess.codeNames');
  const ref = useRef<HTMLButtonElement>(null);
  const plan = useRef<() => void>(noop);
  useEffect(() => {
    const armed = plan;
    return () => armed.current();
  }, []);
  const ask = () => {
    plan.current = planRowFocus(ref.current);
    onRevoke(code);
  };
  return (
    <button
      type="button" ref={ref}
      data-testid={`code-revoke-${code.code}`}
      onClick={ask}
      aria-label={t('turnOffAria', { code: code.code })}
      className={DANGER_ACTION_CLASS}
    >
      {t('turnOff')}
    </button>
  );
}

// planRowFocus —— decided while the row is in the DOM, run once the button has gone. The rows are
// CodeTable's <li>; each opens with its name toggle (aria-expanded).
function planRowFocus(from: HTMLElement | null): () => void {
  const row = rowOf(from);
  const toggles = [row, row?.nextElementSibling, row?.previousElementSibling].map(rowToggle);
  const rest = planFocusAfterRemove(from, true);
  return () => focusFirst(toggles, rest);
}

function rowOf(from: HTMLElement | null): HTMLLIElement | null {
  return from?.closest('li') ?? null;
}

function rowToggle(row: Element | null | undefined): HTMLElement | null {
  return row?.querySelector<HTMLElement>(':scope > div > [aria-expanded]') ?? null;
}

function focusFirst(toggles: (HTMLElement | null)[], rest: () => void): void {
  const el = toggles.find((x) => x?.isConnected === true);
  const dropped = document.activeElement === null || document.activeElement === document.body;
  const go = el ? () => dropped && el.focus() : rest;
  go();
}

function noop(): void {}

function CodeCardTitle({ code }: { code: CodeView }) {
  return (
    <div className="col-span-full lg:col-span-4 min-w-0">
      <h3 className="font-serif text-(--color-ink) text-lead font-medium tracking-[-0.01em] truncate min-w-0">
        {code.label}
      </h3>
      <div className="mono text-meta tracking-[0.04em] text-(--color-muted) mt-1">
        <span className="text-(--color-ink)">{code.code}</span>
        <span className="ml-3" data-testid={`code-landing-${code.code}`}>{`/c/${code.slug}`}</span>
        <PurposeText purpose={code.purpose} />
      </div>
    </div>
  );
}


function PurposeText({ purpose }: { purpose?: string }) {
  return purpose ? (
    <>
      <span className="text-(--color-faint) mx-2">·</span>
      <span>{purpose}</span>
    </>
  ) : null;
}

function CodeCardBody({ code, onShowQR }: { code: CodeView; onShowQR: (c: CodeView) => void }) {
  return (
    // One row: who has it (3–4), what it can read (5–6), the QR (7–8), how many (9–12).
    <div className="col-span-full grid grid-cols-subgrid gap-y-5">
      <MembersCol codeID={code.id} code={code.code} />
      <RoleCol code={code} />
      <QRCol code={code} onShowQR={onShowQR} />
      <QuotaBar code={code} />
    </div>
  );
}

// PromptCol — #104: the per-code prompt attached to this code (references the prompts
// library). Nothing attached → renders nothing.
function PromptCol({ code }: { code: CodeView }) {
  const t = useTranslations('adminAccess');
  const hook = usePrompts();
  const name = resolvePromptName(hook.prompts, code.prompt_id);
  return name === null ? null : (
    <MetaPair label={t('common.prompt')} className={PAIR}>
      <a
        href="/admin/prompts"
        className="sm-hit inline-flex items-center gap-1 mono text-small tracking-[0.02em] text-(--color-ink) underline underline-offset-4 hover:decoration-2"
        data-testid={`code-prompt-${code.code}`}
      >
        <span className="sm-g-next">{name}</span>
      </a>
    </MetaPair>
  );
}

function resolvePromptName(
  prompts: readonly PromptView[], promptID: string | null | undefined,
): string | null {
  return promptID ? namePartOrShortID(prompts.find((p) => p.id === promptID), promptID) : null;
}

function namePartOrShortID(found: PromptView | undefined, promptID: string): string {
  return found ? found.name : `${promptID.slice(0, 8)}…`;
}

function RoleCol({ code }: { code: CodeView }) {
  const t = useTranslations('adminAccess');
  return (
    <MetaPair label={t('common.corpus')} className={PAIR}>
      <RoleLink roleID={code.assumed_role_id} roleName={code.role_name} />
    </MetaPair>
  );
}

// RoleLink — the role this code assumes, shown **by name**. It used to print
// `roleID.slice(0, 8)}…`, a truncated UUID: every other spot on the card reads in plain
// language, but here the owner had to cross-reference `e1db285a…` against /admin/roles.
// The role's name is exactly what the owner named it ("public"/"ext-mcp-verify") — the only
// clue to who this code is meant for.
// The name comes on the code row itself (the list joins it): the roles list pages, so a card can
// no longer look it up there. roleLabel — the name; a truncated id when the role is gone.
// The built-in role every new code gets is named in the words the new-code form uses.
// The built-in role's words are codeUi.builtInRole (the key the new-code form's option uses).
function roleLabel(t: Translator, roleName: string, roleID: string): string {
  return roleName === 'invited' ? t('codeUi.builtInRole') : (roleName || `${roleID.slice(0, 8)}…`);
}

function RoleLink({ roleID, roleName }: { roleID: string; roleName: string }) {
  const t = useTranslations('adminAccess');
  const label = roleLabel(t, roleName, roleID);
  return (
    <a
      href={`/admin/roles?role=${encodeURIComponent(roleName)}`}
      className="sm-hit inline-flex items-center gap-1 mono text-small tracking-[0.02em] text-(--color-ink) underline underline-offset-4 hover:decoration-2"
      data-testid={`code-role-${roleID}`}
      title={label}
    >
      <span className="sm-g-next">{label}</span>
    </a>
  );
}

// No MetaPair label: the toggle says "who has used it" in the same mono kicker style, so it is
// the column's head; a label above it repeated the same words.
function MembersCol({ codeID, code }: { codeID: string; code: string }) {
  return (
    <div className={PAIR}>
      <MembersBlock codeID={codeID} code={code} />
    </div>
  );
}

// QRCol — the small QR on the card **is** the share entry point: clicking it opens a large
// image + a copyable link + print (F-D-12).
//
// Before this fix, `CodeCard` accepted `onShowQR` as `_onShowQR` (the "deliberately unused"
// convention): the whole wire was cut right at the card, so `CodeQRModal` — the **only**
// place in the product with a copy-link action — was unreachable, and the owner had to hand
// out a code by copying that URL off the card by hand. A 72px QR isn't meant to be scanned
// anyway.
function QRCol({ code, onShowQR }: { code: CodeView; onShowQR: (c: CodeView) => void }) {
  const t = useTranslations('adminAccess');
  const link = buildShareLink(code.code);
  return (
    <MetaPair label={t('codeCard.qrLabel')} className={PAIR}>
      <button
        type="button"
        onClick={() => onShowQR(code)}
        data-testid="code-qr-open"
        title={t('codeCard.openShare')}
        className="sm-hit cursor-pointer hover:opacity-70 transition-opacity"
      >
        <span data-testid="code-qr"><QRCode value={link} size={72} /></span>
      </button>
    </MetaPair>
  );
}

// OpensCol — what this code opens when scanned. Defaults to the visitor chat; attaching a
// page switches it to that page ("pages give a code a rendering").
//
// **The binding lives on the code**, so "at most one page per code" is baked into this
// dropdown's shape itself — single-select, picking a new one replaces the old one, there is
// no "add another page" action available. The empty option = unbind, spelled out explicitly
// as "visitor chat": without that, "no page attached" and "this build just doesn't show the
// binding yet" would look identical on screen.
// withCurrentPage —— the page options, plus this code's current page when it is not among them (it
// is older than the options' first page), so the select still shows what the code opens.
function withCurrentPage(
  options: readonly { id: string; slug: string }[], current: string,
): readonly { id: string; slug: string }[] {
  const missing = current !== '' && !options.some((p) => p.slug === current);
  return missing ? [{ id: `current-${current}`, slug: current }, ...options] : options;
}

function OpensCol({ code }: { code: CodeView }) {
  const t = useTranslations('adminAccess');
  const { setMicrosite } = CODE_MUTATIONS;
  const rows = withCurrentPage(useMicrositeOptions(), code.microsite_slug);
  const run = useAction();
  const selectID = useId();
  const onPick = (slug: string) => run(
    () => setMicrosite(code.id, slug),
    {
      success: slug === ''
        ? t('codeCard.toast.opensChat', { code: code.code })
        : t('codeCard.toast.opensPage', { code: code.code, slug }),
    },
  );
  return (
    // col-span-full — this cell holds **an address** (`/p/reading-room`), not a short word.
    // Squeezed into a three-column grid it truncated its own value to `the visitor ch⌄`: a
    // dropdown the owner can't finish reading, unable to tell which page this code opens
    // (UX-99).
    // The caption is the select's <label>, so the dropdown carries its name.
    <MetaPair label={<label htmlFor={selectID}>{t('codeNames.whatItOpens')}</label>} className="col-span-full lg:col-span-5">
      <SelectField
        id={selectID}
        className="w-full"
        mono
        value={code.microsite_slug}
        onChange={(e) => void onPick(e.target.value)}
        testid={`code-opens-${code.code}`}
      >
        <option value="">{t('codeCard.opensChat')}</option>
        {rows.map((p) => (
          <option key={p.id} value={p.slug}>{t('codeCard.opensPageOption', { slug: p.slug })}</option>
        ))}
      </SelectField>
    </MetaPair>
  );
}

function QuotaBar({ code }: { code: CodeView }) {
  const t = useTranslations('adminAccess');
  // The quota reads **used / total**, not just "total". Showing only the cap makes a full
  // code and a brand-new code look identical on this card, while the visitor side is
  // already blocked by member_quota_reached — neither side can see it, so no one can act on
  // it (F-D-2). The visitor header bar has always shown it this way: "1 / 5 names".
  const sessions = usageSummary(t, code.member_count, code.max_members);
  const turns = turnSummary(t, code.max_turns_per_session);
  const filled = fillPercent(code.member_count, code.max_members);
  return (
    <div className="col-span-full lg:col-span-4" data-testid={`code-quotas-${code.code}`}>
      <div className="mono text-meta tracking-[0.12em] uppercase text-(--color-muted) mb-2">{t('codeUi.howMany')}</div>
      <div className="flex flex-col gap-2">
        <div className="h-1 bg-(--color-rule) rounded-full overflow-hidden">
          {/* Width is this code's real usage ratio (0-100): differs per card, changes as
              members join. Tailwind's fixed step scale can't express it — and that
              inability to express it is exactly why the previous version hardcoded w-0
              (F-D-2). */}
          <div
            className="h-full bg-(--color-ink) rounded-full"
            // eslint-disable-next-line no-restricted-syntax -- ratio computed at runtime, see above
            style={{ width: `${filled}%` }}
            data-testid={`code-quota-fill-${code.code}`}
          />
        </div>
        <span className="mono text-meta tracking-[0.04em] text-(--color-muted)">
          {sessions} · {turns}
        </span>
      </div>
    </div>
  );
}

function turnSummary(t: Translator, n: number | null | undefined): string {
  return n ? t('codeUi.turnsEach', { n }) : t('codeUi.turnsOpen');
}

// usageSummary — write "used / total" when there's a cap; even uncapped codes should show
// how many joined: an unlimited code is still worth knowing the headcount for.
function usageSummary(t: Translator, used: number, cap: number | null | undefined): string {
  return cap ? t('codeUi.placesCapped', { used, cap }) : t('codeUi.usageOpen', { n: used });
}

// fillPercent — leave it empty when uncapped (any fill value would be fake); cap at 100 when
// there's a limit: 11/10 has really happened, and showing it as full beats blowing out the
// container.
function fillPercent(used: number, cap: number | null | undefined): number {
  return cap && cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 0;
}

// A.3-IAM-5: ScopeBlock / PathPerm / UnrestrictedHint removed — ACL is inferred from role.

function CodeCardFooter({ code, link }: { code: CodeView; link: string }) {
  return (
    // Columns: status and expiry 3–6, the share link 7–10, the conversations link ending on 12.
    <div className="col-span-full grid grid-cols-subgrid gap-y-2 pt-3 border-t border-(--color-rule) lg:items-baseline">
      <FooterTop
        status={code.status} link={link} expiresAt={code.expires_at}
        followsPage={code.expiry_follows_page}
      />
      <div className="col-span-full lg:col-span-2 lg:justify-self-end">
        <ConversationsLink code={code.code} />
      </div>
    </div>
  );
}
function FooterTop({ status, link, expiresAt, followsPage }: {
  status: string; link: string; expiresAt?: string; followsPage: boolean;
}) {
  // The state is on the row; the footer says only when it ends.
  void status;
  return (
    <>
      <span className="col-span-full lg:col-span-4 mono text-meta tracking-[0.12em] text-(--color-faint)">
        <ExpiryText iso={expiresAt} followsPage={followsPage} />
      </span>
      <span className="col-span-full lg:col-span-4 mono text-meta tracking-[0.12em] text-(--color-faint) truncate min-w-0">{link}</span>
    </>
  );
}

// ExpiryText — expiry shown explicitly: the date, "no expiry", or — bound to an ephemeral page —
// that the page's clock decides. The owner sees at a glance when this code stops working.
function ExpiryText({ iso, followsPage }: { iso?: string; followsPage: boolean }) {
  const t = useTranslations('adminAccess');
  const label = useExpiryLabel(iso, followsPage);
  return (
    <span className="text-(--color-muted)" data-testid="code-expiry">
      {t(`codeCard.${label.key}`, { date: label.date }).replace(/^·\s*/, '')}
    </span>
  );
}

function ConversationsLink({ code }: { code: string }) {
  const t = useTranslations('adminAccess');
  return (
    <Link
      href={`/admin/conversations?code=${encodeURIComponent(code)}`}
      className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink) hover:underline underline-offset-4"
    >
      <span className="sm-g-next">{t('codeCard.viewConversations')}</span>
    </Link>
  );
}
