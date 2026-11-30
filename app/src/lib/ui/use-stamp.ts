// useStamp —— a date or a time, in the page's locale (next-intl), in the reader's time zone.
// This is the one place the product formats a time for a reader (format-time.ts keeps only the
// UTC audit stamp and the parse helper). One concept, one format:
//   · `minute`  —— "when exactly" (a key last used, a post sent, a transcript line);
//   · `day`     —— "which day" (submitted, deleted, updated);
//   · `utcDay`  —— a calendar day stored as an instant (a code's expiry is `${day}T23:59:59Z`):
//                  read in UTC, so a reader east of UTC sees the day the owner picked;
//   · `ago`     —— "how long ago" in lists and cards, relative in the page locale; past a week it
//                  becomes the day, and a future instant reads as the minute.
// P-i18n: a raw ISO string ("2026-09-26T10:15:00Z") is machine text, and its first 16 characters
// are UTC, which read as local time are hours off.
// Bad input comes back unchanged, so broken data stays visible (format-time.ts does the same).

import { useEffect, useState } from 'react';
import { useFormatter, type DateTimeFormatOptions } from 'next-intl';

import { stampWith } from '@/lib/ui/format-time';

type Options = DateTimeFormatOptions;

const MINUTE: Options = { dateStyle: 'medium', timeStyle: 'short' };
const DAY: Options = { dateStyle: 'medium' };
// A bare day ("2026-09-01") is a calendar day, not an instant: read in UTC, no zone moves it.
const BARE_DAY: Options = { dateStyle: 'medium', timeZone: 'UTC' };
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface Stamp {
  minute: (iso: string) => string;
  day: (iso: string) => string;
  utcDay: (iso: string) => string;
  ago: (iso: string) => string;
}

// useReaderZone —— the browser's time zone, read after mount. next-intl's own zone is the server's
// (no timeZone is configured), so without this a client render shows the server's clock. The first
// render keeps the server's zone, so a server-rendered date hydrates without a mismatch.
function useReaderZone(): string | undefined {
  const [zone, setZone] = useState<string | undefined>(undefined);
  useEffect(() => { setZone(Intl.DateTimeFormat().resolvedOptions().timeZone); }, []);
  return zone;
}

type Band = 'future' | 'recent' | 'old';
const bandOf = (delta: number): Band => (delta < 0 ? 'future' : delta < WEEK_MS ? 'recent' : 'old');

export function useStamp(): Stamp {
  const format = useFormatter();
  const timeZone = useReaderZone();
  // No key at all before mount: an explicit `timeZone: undefined` would override next-intl's zone.
  const zone: Options = timeZone === undefined ? {} : { timeZone };
  const fmt = (iso: string, opts: Options): string => stampWith(iso, (d) => format.dateTime(d, { ...zone, ...opts }));
  const minute = (iso: string): string => fmt(iso, MINUTE);
  const day = (iso: string): string => fmt(iso, iso.length === 10 ? BARE_DAY : DAY);
  const ago = (iso: string): string => stampWith(iso, (d) => {
    const now = Date.now();
    const by: Record<Band, () => string> = {
      future: () => minute(iso),
      recent: () => format.relativeTime(d, now),
      old: () => day(iso),
    };
    return by[bandOf(now - d.getTime())]();
  });
  return { minute, day, utcDay: (iso) => fmt(iso, BARE_DAY), ago };
}
