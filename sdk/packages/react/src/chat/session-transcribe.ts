// session-transcribe —— a recording turned into text on this conversation's session, opened the same
// way a question opens it. A codeless visitor has no session before their first question, and that
// first question can be a spoken one: reading the stored session only sent an empty token, and every
// recording was refused with a 401 (sijie.xyz, 2026-12-24).

'use client';

import { transcribeRecording, type TranscribeResult } from './api.js';
import { ensureSession, type PageSession, type SessionDeps } from './page-session.js';
import { settleGoneSession } from './session-gone.js';

// NO_SESSION_CODE —— the transcribe route's 401: the token names no live session.
const NO_SESSION_CODE = 'unauthorized';

export type Transcribe = (audio: Blob) => Promise<TranscribeResult>;

interface SessionRefs {
  sessionRef: React.MutableRefObject<PageSession | null>;
  docConvRef: React.MutableRefObject<string | null>;
}

export async function transcribeOnSession(
  audio: Blob, deps: SessionDeps, { sessionRef, docConvRef }: SessionRefs,
): Promise<TranscribeResult> {
  const send = async (): Promise<TranscribeResult> =>
    transcribeRecording(audio, (await ensureSession(sessionRef, deps)).sessionToken);
  const first = await send();
  if (first.ok || first.code !== NO_SESSION_CODE) return first;
  // The session lapsed: the same settlement as a refused question (session-gone.ts), then once more.
  sessionRef.current = null;
  docConvRef.current = null;
  return await settleGoneSession() ? send() : first;
}
