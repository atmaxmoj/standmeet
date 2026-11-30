// ReportArtifactPage —— the render layer for the standalone /report/[id]
// route. Client component because it fetches then writes an iframe, and the
// iframe triggers print.

'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  fetchReport, downloadReportPDF, type ReportLoadState,
} from '@/lib/page/report-fetch';
import { reportDocument } from '@/lib/page/report-document';
import { usePending } from '@/lib/ui/use-pending';
import styles from '@/components/page/ReportArtifactPage.module.css';

interface Props {
  reportID: string;
}

export function ReportArtifactPage({ reportID }: Props) {
  const t = useTranslations('page');
  const [state, setState] = useState<ReportLoadState>({ kind: 'loading' });
  // nudged —— PRINT was pressed before the report arrived: the status line says it is still loading.
  const [nudged, setNudged] = useState(false);
  // failed —— the last DOWNLOAD PDF did not produce a file: the status line says so.
  const [failed, setFailed] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  // One name for the bar and the frame's title (the frame's used to be hard-coded English).
  const title = t('report.title', { id: reportID.slice(0, 8) });

  useEffect(() => {
    let cancelled = false;
    void fetchReport(reportID).then((res) => {
      cancelled || setState(res);
    });
    return () => { cancelled = true; };
  }, [reportID]);

  return (
    <div className={styles['shell']} data-testid="report-page">
      {/* The two actions are grouped together at the right end. The three
          children used to sit directly on `space-between`, so `DOWNLOAD PDF`
          landed at the **dead center** of this bar and `PRINT` sat at the
          right end — the same class of thing (actions on this report) got
          split across two spots, forcing the reader to parse each one
          separately. Same family as UX-52: items on one bar need grouping
          by kind, not even spacing. */}
      <header className={styles['bar']}>
        <span className={styles['title']}>{title}</span>
        <div className={styles['actions']}>
          <DownloadBtn reportID={reportID} onResult={(ok) => setFailed(!ok)} />
          <PrintBtn iframeRef={iframeRef} onEarly={() => setNudged(true)} />
        </div>
      </header>
      <ReportBody state={state} iframeRef={iframeRef} title={title} nudged={nudged} failed={failed} />
    </div>
  );
}

// PRINT stays enabled: with the frame there it prints; pressed before the report arrived, it says
// "still loading" in the status line instead of sitting greyed with no reason.
function PrintBtn({ iframeRef, onEarly }: {
  iframeRef: React.RefObject<HTMLIFrameElement | null>; onEarly: () => void;
}) {
  const t = useTranslations('page');
  return (
    <button
      type="button" className={styles['printBtn']}
      onClick={() => triggerPrint(iframeRef, onEarly)}
      data-testid="report-print"
    >
      {t('report.print')}
    </button>
  );
}

// The PDF comes from the server, not from the frame. While its download runs a repeat press is
// ignored (usePending); the button is never disabled, so focus stays on it.
// onResult —— whether this press produced a file; a refusal or a network failure is false, and the
// page's status line says so (a failed download used to say nothing).
// Its words stay "download PDF" while it works (settled rule): aria-busy + sm-pending carry the state.
function DownloadBtn({ reportID, onResult }: { reportID: string; onResult: (ok: boolean) => void }) {
  const t = useTranslations('page');
  const pending = usePending();
  const download = () => downloadReportPDF(reportID).then((r) => onResult(r.ok), () => onResult(false));
  return (
    <button
      type="button" className={`sm-pending ${styles['printBtn']}`}
      {...pending.props(download)}
      data-testid="report-download-pdf"
    >
      <span className="sm-g-down">{t('report.download')}</span>
    </button>
  );
}

// The status region is always mounted (role=status): "loading" turning into an error is a text
// change inside it, so the error is read. Ready empties it and the frame follows.
function ReportBody({ state, iframeRef, title, nudged, failed }: {
  state: ReportLoadState; iframeRef: React.RefObject<HTMLIFrameElement | null>; title: string;
  nudged: boolean; failed: boolean;
}) {
  const t = useTranslations('page');
  // The first line that applies: PRINT pressed too early, then a failed download, then the load state.
  const text = firstLine([
    [nudgedWhileLoading(state, nudged), t('report.stillLoading')],
    [failed, t('report.downloadFailed')],
  ], statusText(t, state.kind));
  return (
    <>
      <Status text={text} />
      {state.kind === 'ready'
        ? <ReportFrame html={state.html} iframeRef={iframeRef} title={title} />
        : null}
    </>
  );
}

// A failed load says what to do in plain words; the fetch's own reason ("status 403", "no session")
// is for the logs, not the reader.
const STATUS_KEY: Record<ReportLoadState['kind'], 'report.loading' | 'report.loadFailed' | null> = {
  loading: 'report.loading', error: 'report.loadFailed', ready: null,
};

function statusText(t: (key: 'report.loading' | 'report.loadFailed') => string, kind: ReportLoadState['kind']): string {
  const key = STATUS_KEY[kind];
  return key === null ? '' : t(key);
}

function ReportFrame({ html, iframeRef, title }: {
  html: string; iframeRef: React.RefObject<HTMLIFrameElement | null>; title: string;
}) {
  return (
    <iframe
      ref={iframeRef} className={styles['frame']} title={title}
      sandbox="allow-same-origin" srcDoc={reportDocument(html)}
      data-testid="report-iframe"
    />
  );
}

function Status({ text }: { text: string }) {
  return (
    <div role="status">
      {text === '' ? null : <p className={styles['status']} data-testid="report-status">{text}</p>}
    </div>
  );
}

function firstLine(lines: readonly (readonly [boolean, string])[], otherwise: string): string {
  return lines.find(([when]) => when)?.[1] ?? otherwise;
}

function nudgedWhileLoading(state: ReportLoadState, nudged: boolean): boolean {
  return nudged && state.kind === 'loading';
}

// triggerPrint —— prints the frame once it is there; before that, onEarly says why nothing printed.
function triggerPrint(ref: React.RefObject<HTMLIFrameElement | null>, onEarly: () => void): void {
  const w = ref.current?.contentWindow;
  w ? w.print() : onEarly();
}
