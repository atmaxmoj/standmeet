// TopBar — the admin header bar. Left: standmeet · {handle} · admin · live dot.
// Center: CorpusConstellation (corpus link graph: node size = link degree).
// Right: build info + email + sign-out.

'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { LocaleSwitch } from '@/components/page/LocaleSwitch';
import { ModalShell } from '@/components/admin/modals/ModalShell';
import { useAppVersion } from '@/lib/app-version';
import { signOut } from '@/lib/admin/sign-out';
import { usePending } from '@/lib/ui/use-pending';
import { useInstanceLiveness } from '@/lib/state/instance-liveness';
import { useTheme } from '@/lib/page/use-theme';

type Props = {
  handle: string;
  email: string;
  // Toggle for the sidebar drawer. Only shown below `lg` — the sidebar is always
  // visible on desktop, so no toggle is needed there.
  navOpen: boolean;
  onToggleNav: () => void;
};

// The version string comes from useAppVersion — reported by the running process
// itself. The previous version had a `buildTag?: string` prop with a constant
// default, and no call site ever passed it: that prop's only effect was making
// a constant look like it came "from outside" (F-C-10). The prop is gone now.
export function TopBar({ handle, email, navOpen, onToggleNav }: Props) {
  const buildTag = useAppVersion();
  // Sign-out is a one-click way to lock yourself out of the admin (you have to sign in again to get
  // back). The button opens a confirm modal instead of signing out immediately — an accidental click
  // shouldn't end the session.
  const [confirming, setConfirming] = useState(false);
  return (
    <header className="flex items-center px-4 sm:px-8 h-14 border-b border-(--color-rule) shrink-0 gap-3 sm:gap-4">
      <NavToggle open={navOpen} onToggle={onToggleNav} />
      <TopBarBrand handle={handle} />
      {/* The constellation is a **decorative** information layer. On narrow
          screens it competes with the brand block and the right-side group for
          the same 56px bar, and all three get squeezed. It's the one thing here
          that loses nothing if dropped, so it's the one that gets dropped. */}
      {/* The scrolling corpus ticker is gone: it was cut off at both ends and carried nothing a
          newcomer acts on. The space stays empty so the right-hand controls keep their place. */}
      <div className="flex-1" />
      <TopBarMeta email={email} buildTag={buildTag} onSignOut={() => setConfirming(true)} />
      {confirming ? <SignOutConfirm onCancel={() => setConfirming(false)} /> : null}
    </header>
  );
}

// SignOutConfirm — the confirm step for sign-out. Cancel closes it (and the backdrop / close does
// too, via ModalShell); the accent button actually signs out.
function SignOutConfirm({ onCancel }: { onCancel: () => void }) {
  const t = useTranslations('adminShell.topBar');
  const pending = usePending();
  const foot = (
    <>
      <button
        type="button" onClick={onCancel} data-testid="signout-cancel"
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink)"
      >
        {t('signOutConfirmCancel')}
      </button>
      <button
        type="button" {...pending.props(signOut)} data-testid="signout-confirm-btn"
        className="sm-pending sm-hit sm-btn sm-btn-accent"
      >
        {t('signOut')}
      </button>
    </>
  );
  return (
    <ModalShell onClose={onCancel} title={t('signOutConfirmTitle')} maxWidth={420} footer={foot}>
      <div className="px-6 py-6" data-testid="signout-confirm">
        <p className="font-serif text-body text-(--color-muted)">{t('signOutConfirmBody')}</p>
      </div>
    </ModalShell>
  );
}

// NavToggle — the drawer toggle. Text, not an icon: this whole chrome speaks in
// lowercase mono labels (`view public ↗` / `sign out`); a hamburger icon would
// import a different vocabulary.
//
// Below lg it is not in the bar at all: `sm-nav-thumb` (grid-shell.css) fixes it at the bottom-left,
// in the thumb's reach, above the home indicator. It stays in this component because the open state
// lives here; `position: fixed` takes it out of the bar's flow.
function NavToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const t = useTranslations('adminShell.topBar');
  return (
    <button
      type="button"
      onClick={onToggle}
      data-testid="admin-nav-toggle"
      aria-expanded={open}
      aria-controls="admin-sidebar"
      // No sm-hit: the bar is 48px by its own rule (grid-shell.css). The later `.sm-hit` min-height
      // used to win and render it 24px tall.
      className="lg:hidden sm-nav-thumb inline-flex items-center shrink-0 mono text-meta tracking-[0.14em] uppercase text-(--color-muted) hover:text-(--color-ink) transition-colors"
    >
      {/* The name stays "sections"; aria-expanded carries open/closed, and sm-g-menu draws ▾ / ▴ from it. */}
      <span className="sm-g-menu">{t('navOpen')}</span>
    </button>
  );
}

// On narrow screens this bar is only 358px wide, and it has to fit `sections`
// + the full brand name + version + `view public` + `sign out`. The previous
// version had every group `shrink-0`, so the right-side group got pushed
// entirely off screen: the version badge was cut to half a circle, and
// `sign out` — the owner's only sign-out entry point — didn't show at all.
//
// What yields is the **explanatory** segments (`/ admin · <handle>` — the
// person is already in admin, and the title bar already says whose instance
// this is). What stays is the brand, whether this machine is alive, and
// sign-out. What moved isn't gone: version, email, and view public live in
// the drawer footer, which already explains what this instance is.
function TopBarBrand({ handle }: { handle: string }) {
  const t = useTranslations('adminShell.topBar');
  return (
    <div className="flex items-baseline gap-3 mono text-meta tracking-[0.14em] uppercase min-w-0">
      {/* On a phone the bar holds the menu, the live dot and three controls; the brand word is the
          one thing the owner does not need to read there. */}
      <span className="text-(--color-ink) max-sm:hidden">{t('brand')}</span>
      <span className="text-(--color-faint) hidden lg:inline">/</span>
      <span className="text-(--color-muted) hidden lg:inline">{t('admin')}</span>
      <span className="text-(--color-faint) hidden lg:inline">·</span>
      <span className="text-(--color-muted) hidden lg:inline truncate">{handle}</span>
      <LiveDot />
    </div>
  );
}

// LiveDot — the word it shows must **be** this instance's current state (F-N-6).
// It used to be a constant: when the backend was down and the body said the
// section failed to load, the header still said `● LIVE`.
// Now it reads instance-liveness — derived from requests that already
// happened, no extra polling.
const LIVE_LABEL_BASE = 'text-(--color-faint) text-meta tracking-[0.14em]';
const LIVE_LABEL: Record<string, { key: 'live' | 'notAnswering'; cls: string; dot: string }> = {
  true: { key: 'live', cls: `${LIVE_LABEL_BASE} max-sm:hidden`, dot: 'max-sm:hidden' },
  false: { key: 'notAnswering', cls: LIVE_LABEL_BASE, dot: '' },
};

function LiveDot() {
  const t = useTranslations('adminShell.topBar');
  const liveness = useInstanceLiveness();
  const live = liveness === 'live';
  return (
    // On a phone, while all is well, the dot alone said nothing a newcomer could read: it shows only
    // when the instance stops answering (then with its words).
    <span className={`inline-flex shrink-0 items-center gap-2 ml-2 ${LIVE_LABEL[String(live)]!.dot}`}>
      <span className={`inline-block w-1.5 h-1.5 rounded-full ${live
        ? 'bg-(--color-accent) live-dot'
        : 'bg-(--color-faint)'}`}
      />
      <span
        data-testid="shell-liveness"
        // On a phone the bar has no room for the word while all is well: the dot says it. When the
        // instance stops answering the words come back, because that is the state to read.
        className={LIVE_LABEL[String(live)]!.cls}
      >
        {t(LIVE_LABEL[String(live)]!.key)}
      </span>
    </span>
  );
}

// ThemeToggle — day/night for the admin. The admin had none, so an owner on a dark OS was stuck with
// a bright-cream backend (owner: "我 admin 这边怎么没办法调白天黑夜的"). Shares useTheme with the
// public TopBar (flips `.dark` on <html>, writes the same localStorage lock), and the whole app's
// tokens already swap under `html.dark` — so this is a control, not a new theme. Text, not an icon, to
// match this chrome's lowercase-mono vocabulary. It is a switch: the label names the mode ("dark
// mode") and never changes; aria-pressed says whether it is on. (It used to show the TARGET state
// with aria-label "toggle theme", so the visible word and the spoken name disagreed.)
function ThemeToggle() {
  const t = useTranslations('adminShell.topBar');
  const { dark, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      data-testid="admin-theme-toggle"
      aria-pressed={dark}
      className="sm-hit sm-pressed-mark inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-faint) hover:text-(--color-ink) aria-pressed:text-(--color-ink) transition-colors"
    >
      {t('darkMode')}
    </button>
  );
}

function TopBarMeta({
  email, buildTag, onSignOut,
}: { email: string; buildTag: string; onSignOut: () => void }) {
  const t = useTranslations('adminShell.topBar');
  return (
    <div className="flex items-baseline gap-4 shrink-0 ml-auto">
      {/* Version / view public / email yield to `sign out` on narrow screens;
          all three live in the drawer footer. */}
      {/* The version is a fact, not a control: plain muted text, no bordered pill. */}
      <span data-testid="build-tag" className="hidden lg:inline mono text-meta text-(--color-muted)">{buildTag}</span>
      <Link
        href="/"
        className="sm-hit items-center mono text-meta tracking-[0.14em] uppercase text-(--color-faint) hover:text-(--color-ink) hover:underline underline-offset-4 transition-colors hidden lg:inline-flex"
      >
        <span className="sm-g-next">{t('viewPublic')}</span>
      </Link>
      <span className="mono text-meta text-(--color-muted) hidden xl:inline">{email}</span>
      <ThemeToggle />
      <LocaleSwitch />
      <button
        type="button"
        onClick={onSignOut}
        data-testid="signout"
        className="sm-hit inline-flex items-center mono text-meta tracking-[0.14em] uppercase text-(--color-faint) hover:text-(--color-accent) transition-colors"
      >
        {t('signOut')}
      </button>
    </div>
  );
}
