// PhoneMenu —— what a visitor bar cannot fit on one line on a phone, behind one "menu" button. From
// 640px up the button is gone and the same children sit in the bar itself: one copy of every
// control, and CSS alone decides which form it takes (sm-mobile.css), so it is right from SSR.
//
// popover="auto": the browser gives the top layer, Esc, an outside tap and focus return.

'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { useVisitorSessionStore, type VisitorSession } from '@standmeet/sdk';
import { presetLabel } from '@/lib/inference/preset-label';

export function PhoneMenu({ children }: { children: ReactNode }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  // A soft navigation keeps the layout mounted, so the menu closes itself on arrival.
  useEffect(() => { panel.current?.hidePopover(); }, [pathname]);
  const t = useTranslations('visitor.wikiTopBar');
  return (
    <>
      <button type="button" popoverTarget={id} data-testid="phone-menu" className="sm-hit sm-phone-menu-button">
        <span className="sm-g-menu">{t('menu')}</span>
      </button>
      <div id={id} ref={panel} popover="auto" className="sm-phone-menu">
        <PhoneSessionStatus />
        {children}
      </div>
    </>
  );
}

// PhoneSessionStatus —— which code (or key) this visitor is on: the phone bar has no room for it.
// A public session has neither, so it says nothing.
function PhoneSessionStatus() {
  const session = useVisitorSessionStore((s) => s.session);
  return session === null ? null : <SessionStatus s={session} />;
}

function SessionStatus({ s }: { s: VisitorSession }) {
  const t = useTranslations('visitor.sessionStrip');
  return s.byoai
    ? <StatusLine words={t('byoaiMode', { provider: presetLabel(s.byoaiProvider) })} />
    : s.code === null ? null : <StatusLine words={t('codeShown', { code: s.code })} />;
}

function StatusLine({ words }: { words: string }) {
  return <p className="sm-phone-menu-status" data-testid="phone-session-status">{words}</p>;
}
