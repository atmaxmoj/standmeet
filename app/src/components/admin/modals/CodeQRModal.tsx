// CodeQRModal — shows a large QR + share link for a given code.

'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Btn } from '@/components/admin/atoms/Btn';
import { QRCode } from '@/components/admin/atoms/QRCode';
import { ModalShell } from '@/components/admin/modals/ModalShell';
import { buildShareLink } from '@/lib/admin/code-share';

import type { CodeView } from '@/lib/admin/use-codes';

type Props = { code: CodeView; onClose: () => void };

export function CodeQRModal({ code, onClose }: Props) {
  const link = buildShareLink(code.code);
  const tq = useTranslations('adminShell.codeQr');
  return (
    // View-only: the header's close is the one close (a foot holding only "close" repeated it).
    <ModalShell onClose={onClose} kicker={tq('kicker')} title={code.label}>
      <div className="px-6 py-8 flex flex-col items-center" data-testid="code-qr-modal">
        <div className="p-4 border border-(--color-rule) bg-(--color-paper)">
          <QRCode value={link} size={240} />
        </div>
        <QRMeta code={code.code} link={link} />
        <QRActions link={link} />
      </div>
    </ModalShell>
  );
}

function QRMeta({ code, link }: { code: string; link: string }) {
  return (
    <div className="mono text-meta tracking-[0.04em] text-(--color-muted) mt-5 text-center">
      <div className="text-(--color-ink)">{code}</div>
      <div className="mt-1 text-(--color-faint) break-all">{link}</div>
    </div>
  );
}

type CopyState = '' | 'copied' | 'copyFailed';

// The copy result is said beside the buttons, inside the modal: a toast would sit behind it.
function QRActions({ link }: { link: string }) {
  const t = useTranslations('adminShell.codeQr');
  const te = useTranslations('adminAccess.embeds');
  const [state, setState] = useState<CopyState>('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setState('copied');
    } catch {
      setState('copyFailed');
    }
  };
  return (
    <div className="flex flex-col items-center gap-2 mt-6">
      <div className="flex flex-wrap justify-center items-center gap-3">
        <Btn kind="outline" onClick={() => void copy()}>{t('copyLink')}</Btn>
        <Btn kind="outline" onClick={() => window.print()}>{t('printQr')}</Btn>
      </div>
      <span role="status" className="mono text-meta text-(--color-muted)" data-testid="code-qr-copy-status">
        {state ? te(state) : ''}
      </span>
    </div>
  );
}
