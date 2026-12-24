// ApiSection —— /admin/api-mcp, "connect Claude".
//
// A newcomer follows three numbered steps: give this computer a key, paste a block into Claude,
// restart Claude and say a line. Each step says done / now / next, read from the keys this
// instance already lists — a key exists (step 1 done), a key has been used (step 3 done). Then the
// keys as a list that says what each may do. Everything else this page holds (keys for other
// programs, the raw MCP address, tools from other servers, the chat on another site) sits behind
// one disclosure: "other ways in".

'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRef, type ReactNode } from 'react';

import { AdminSectionHead } from '@/components/admin/AdminSectionHead';
import { ListPane } from '@/components/admin/ListPane';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { NewlyCreatedBanner } from '@/components/admin/sections/api/NewlyCreatedBanner';
import { NewTokenInline } from '@/components/admin/sections/api/NewTokenInline';
import { TokenRow } from '@/components/admin/sections/api/TokenRow';
import { MCPClientPanel } from '@/components/admin/sections/api/MCPClientPanel';
import { MCPDownloadPanel } from '@/components/admin/sections/api/MCPDownloadPanel';
import { MCPServersPanel } from '@/components/admin/sections/api/MCPServersPanel';
import { APIKeysPanel } from '@/components/admin/sections/api/APIKeysPanel';
import { OAuthGrantsPanel } from '@/components/admin/sections/api/OAuthGrantsPanel';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import { useTokens, type TokenItem, type TokensHook } from '@/lib/admin/use-tokens';
import { useRefocusOnChange } from '@/lib/ui/refocus-on-change';
import { useStamp } from '@/lib/ui/use-stamp';

export function ApiSection() {
  const hook = useTokens();
  const t = useTranslations('adminIntegrations.api');
  const count = hook.status === 'ready' ? t('keyCount', { count: hook.tokens.length }) : '';
  return (
    <>
      <SectionHeader
        kicker={t('kicker')}
        slug="api-mcp"
        count={count}
      />
      <ApiBody hook={hook} />
    </>
  );
}

function ApiBody({ hook }: { hook: TokensHook }) {
  return firstLoad(hook) ? <LoadingState /> : <Ready hook={hook} />;
}

// firstLoad —— "loading" is for the first load only: a reload after a write keeps the section on
// screen (ListPane's rule), so focus and scroll stay where the owner was.
function firstLoad(hook: TokensHook): boolean {
  return hook.status === 'idle' || (hook.status === 'loading' && hook.tokens.length === 0);
}

function LoadingState() {
  return (
    <div className="sg-stack">
      <Intro />
      <ListSkeleton count={3} />
    </div>
  );
}

function Ready({ hook }: { hook: TokensHook }) {
  return (
    <div className="sg-stack">
      <Intro />
      <Steps hook={hook} />
      <TokensBlock hook={hook} />
      <OAuthGrantsPanel />
      <OtherWays />
    </div>
  );
}

function Intro() {
  const t = useTranslations('adminIntegrations.design.claude');
  return (
    <div className="sg-panel">
      <p className="sg-7 font-serif text-lead text-(--color-ink)">{t('lead')}</p>
      <p className="sg-prose">{t('leadWhy')}</p>
    </div>
  );
}

// ── the three steps ──────────────────────────────────────────────────────────

type StepState = 'done' | 'now' | 'next';
type Progress = readonly [StepState, StepState, StepState];

// Two facts only: a key exists; the newest key ("this computer's key") was used. Step 2 has no
// fact of its own — pasting leaves no trace until Claude uses the key — so it is done when step 3
// is, and "now" once step 1 is done.
type Phase = 'none' | 'unused' | 'used';

const PROGRESS: Record<Phase, Progress> = {
  none: ['now', 'next', 'next'],
  unused: ['done', 'now', 'next'],
  used: ['done', 'done', 'done'],
};

const PHASE = (key: TokenItem | null): Phase =>
  key === null ? 'none' : key.last_used_at ? 'used' : 'unused';

const STEP_TONE: Record<StepState, string> = {
  done: 'text-(--color-acid)',
  now: 'text-(--color-accent)',
  next: 'text-(--color-muted)',
};

// newestKey — the key made last is the one the steps talk about, so step 3 and its row agree.
function newestKey(tokens: readonly TokenItem[]): TokenItem | null {
  return [...tokens].sort((a, b) => a.created_at.localeCompare(b.created_at)).pop() ?? null;
}

function Steps({ hook }: { hook: TokensHook }) {
  const key = newestKey(hook.tokens);
  const [s1, s2, s3] = PROGRESS[PHASE(key)];
  return (
    <ol className="sg-stack list-none p-0 m-0" data-testid="claude-steps">
      <Step n={1} state={s1} title="step1" why="step1Why">
        <StepOneBody hook={hook} keyItem={key} />
      </Step>
      <Step n={2} state={s2} title="step2" why="step2Why">
        <MCPClientPanel />
      </Step>
      <Step n={3} state={s3} title="step3" why={null}>
        <Connection keyItem={key} />
        <TryLines />
      </Step>
    </ol>
  );
}

// StepOneBody — a done step shows its result in place of its form: the file to save right after
// generating, then the key's name. Another key stays one disclosure away.
function StepOneBody({ hook, keyItem }: { hook: TokensHook; keyItem: TokenItem | null }) {
  const form = <NewTokenInline createToken={hook.createToken} error={hook.error} />;
  const created = bannerView(hook.justCreated);
  const rest = keyItem === null ? form : <KeyReady name={keyItem.name}>{form}</KeyReady>;
  // "done" takes the banner away: focus goes to what replaces it (the disclosure or the form's
  // first field), never <body>.
  const box = useRef<HTMLDivElement>(null);
  useRefocusOnChange(Boolean(created), () => box.current?.querySelector<HTMLElement>('summary, input'));
  return (
    <div className="contents" ref={box}>
      {created ? <NewlyCreatedBanner created={created} dismiss={hook.dismissCreated} /> : rest}
    </div>
  );
}

function KeyReady({ name, children }: { name: string; children: ReactNode }) {
  const t = useTranslations('adminIntegrations.design.claude');
  return (
    <>
      <p className="sg-under font-serif text-body text-(--color-ink)">{t('step1Done', { name })}</p>
      <details className="sg-panel">
        <summary className="sg-under sm-hit cursor-pointer list-none mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)">
          <span className="sm-g-more">{t('anotherKey')}</span>
        </summary>
        <div className="sg-detail-body">{children}</div>
      </details>
    </>
  );
}

function Step({ n, state, title, why, children }: {
  n: number; state: StepState; title: string; why: string | null; children: ReactNode;
}) {
  const t = useTranslations('adminIntegrations.design.claude');
  return (
    <li className="sg-panel sg-rule" data-step-state={state}>
      <div className="sg-row">
        <span className={`sg-label ${STEP_TONE[state]}`}>{t('step', { n, state: t(`state.${state}`) })}</span>
        <div className="sg-8 flex flex-col gap-1">
          <h2 className="m-0 font-serif text-lead text-(--color-ink)">{t(title)}</h2>
          <StepWhy why={why} />
        </div>
      </div>
      {children}
    </li>
  );
}

function StepWhy({ why }: { why: string | null }) {
  const t = useTranslations('adminIntegrations.design.claude');
  return why === null ? null : <p className="font-serif text-small text-(--color-muted)">{t(why)}</p>;
}

// Connection — how a newcomer tells it worked: it names the same key, and the same "last used",
// as that key's row below.
const CONNECTION_TONE: Record<Phase, string> = { none: 'text-(--color-muted)', unused: 'text-(--color-muted)', used: 'text-(--color-acid)' };

function Connection({ keyItem }: { keyItem: TokenItem | null }) {
  const t = useTranslations('adminIntegrations.design.claude');
  const phase = PHASE(keyItem);
  // The reader's zone and the page's locale (useStamp); an ICU date here used the server's zone.
  const { minute } = useStamp();
  const text = {
    none: () => t('step3NoKey'),
    unused: () => t('step3Waiting', { name: keyItem!.name }),
    used: () => t('step3Connected', { name: keyItem!.name, when: minute(keyItem!.last_used_at!) }),
  }[phase]();
  return <p className={`sg-under font-serif text-body ${CONNECTION_TONE[phase]}`} data-testid="claude-connection">{text}</p>;
}

const TRY = ['try1', 'try2', 'try3'] as const;

function TryLines() {
  const t = useTranslations('adminIntegrations.design.claude');
  return (
    <div className="sg-row">
      <span className="sg-label">{t('tryTitle')}</span>
      <div className="sg-8 flex flex-col gap-2">
        {TRY.map((k) => <p key={k} className="font-serif text-body text-(--color-ink)">{t(k)}</p>)}
        <p className="font-serif text-small text-(--color-muted)">{t('tryWhere')}</p>
      </div>
    </div>
  );
}

// ── the keys ─────────────────────────────────────────────────────────────────

function TokensBlock({ hook }: { hook: TokensHook }) {
  const t = useTranslations('adminIntegrations.design.claude');
  return (
    <div className="sg-panel">
      <AdminSectionHead>{t('keys')}</AdminSectionHead>
      <p className="sg-prose">{t('keysWhy')}</p>
      <ListPane status={hook.status} count={hook.tokens.length} empty={<EmptyTokens />}>
        <TokenList tokens={hook.tokens} deleteToken={hook.deleteToken} />
      </ListPane>
    </div>
  );
}

// bannerView —— narrows the tokens hook's justCreated into the shape the banner wants. The hook
// carries more than the banner needs; projecting here keeps the banner's props small.
function bannerView(c: TokensHook['justCreated']):
  { id: string; name: string; plaintext: string } | null {
  return c
    ? { id: c.id, name: c.name, plaintext: c.plaintext }
    : null;
}

function TokenList({
  tokens, deleteToken,
}: { tokens: readonly TokenItem[]; deleteToken: (id: string) => Promise<void> }) {
  return (
    <ul className="sg-panel sg-list" data-testid="token-list">
      {tokens.map((t) => <TokenRow key={t.id} token={t} deleteToken={deleteToken} />)}
    </ul>
  );
}

function EmptyTokens() {
  const t = useTranslations('adminIntegrations.api');
  return (
    <div data-testid="token-list" className="sm-empty mono text-meta text-(--color-faint)">
      {t('empty')}
    </div>
  );
}

// ── other ways in ────────────────────────────────────────────────────────────

function OtherWays() {
  const t = useTranslations('adminIntegrations.design.claude');
  return (
    <details className="sg-panel sg-rule">
      <summary className="sm-hit sg-row cursor-pointer list-none">
        <span className="sg-3 font-serif text-lead text-(--color-ink)"><span className="sm-g-more">{t('otherWays')}</span></span>
        <span className="sg-7 font-serif text-small text-(--color-muted)">{t('otherWaysWhy')}</span>
      </summary>
      {/* The outward API key sits right after the MCP keys above: both kinds of key live on this
          page, and placing them in one place is what makes it clear they are two different things
          (F-K-1). The chat on another site has one home, /admin/embeds; this page only points there. */}
      <div className="sg-detail-body is-stack">
        <APIKeysPanel />
        <MCPDownloadPanel />
        <MCPServersPanel />
        <EmbedPointer />
      </div>
    </details>
  );
}

function EmbedPointer() {
  const t = useTranslations('adminIntegrations.embed');
  return (
    <p className="sg-prose">
      {t.rich('pointer', {
        link: (c) => <Link href="/admin/embeds" className="sm-hit inline-flex items-center text-(--color-ink) underline underline-offset-4">{c}</Link>,
      })}
    </p>
  );
}
