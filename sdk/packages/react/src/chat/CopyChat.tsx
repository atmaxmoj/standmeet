// CopyChat —— one press puts the whole conversation on the clipboard (owner 2026-12-25: a quick way to
// share it). It sits in the composer's line of small controls, so it is in reach however long the
// conversation is. What happened is said beside it: the button's own words never change.

'use client';

import { useEffect, useState } from 'react';

import { useChatT } from '../i18n.js';
import type { Dialog } from './dialog-stream.js';
import { transcriptText } from './transcript-text.js';

const SAID_FOR_MS = 2000;

type Outcome = 'copied' | 'copyFailed';

async function writeClipboard(text: string): Promise<Outcome> {
  try {
    // Absent on a page served over plain http, and refusable: both land in the catch.
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'copyFailed';
  }
}

export function CopyChat({ dialogs }: { dialogs: readonly Dialog[] }) {
  const t = useChatT('composer');
  const who = useChatT('transcript');
  // A fresh object per press, so a second press restarts the clock.
  const [said, setSaid] = useState<{ outcome: Outcome } | null>(null);
  useEffect(() => {
    const clear = setTimeout(() => { setSaid(null); }, SAID_FOR_MS);
    return () => { clearTimeout(clear); };
  }, [said]);
  const text = transcriptText(dialogs, { you: who('you'), ai: who('ai') });
  const copy = async (): Promise<void> => { setSaid({ outcome: await writeClipboard(text) }); };
  return text === '' ? null : (
    <>
      <span role="status" className="smc-copy-status" data-testid="chat-copy-status">
        {said === null ? '' : t(said.outcome)}
      </span>
      <button type="button" className="smc-copy" data-testid="chat-copy" onClick={() => { void copy(); }}>
        {t('copyChat')}
      </button>
    </>
  );
}
