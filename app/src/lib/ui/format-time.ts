// format-time —— the parse-and-pass-through helper behind every reader-facing time, and the one UTC
// audit stamp.
//
// Why (UX-46): across three surfaces in one owner session, three different formats showed up — the
// transcript modal's `8/8/2026, 10:16:07 AM`, the dashboard's "last visit" `2026-08-07T01:09:14Z`,
// and the same page's title `last refresh · now`. One concept, one format
// ([[vocabulary-must-not-diverge]]). The reader-facing formats — `minute`, `day`, `utcDay`, `ago` —
// live in lib/ui/use-stamp (page locale via next-intl, reader's time zone); a server component
// formats through `stampWith` with getFormatter(). Nothing hand-rolls a date any more.
//
// Bad input is returned unchanged: a display function shouldn't swallow the owner's data
// ([[display-fallback-reintroduces-the-bug]] is about the opposite failure — here, returning the
// raw string keeps bad data **visible**, instead of passing it off as good data).

function parse(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * stampUTCMinute —— `2026-09-26T10:15 UTC`. The one UTC stamp, and the one exception to "local
 * timezone": an audit trail (the Tasks panel's periodic-run history) is copied into logs and bug
 * reports, where the server's clock is UTC. The zone is spelled out so it can't be misread as local.
 */
export function stampUTCMinute(iso: string): string {
  const d = parse(iso);
  return d ? `${d.toISOString().slice(0, 16)} UTC` : iso;
}

/**
 * stampWith —— `iso` through a locale formatter (lib/ui/use-stamp's next-intl dateTime, or a server
 * component's getFormatter()), or unchanged when it is not a date (Intl throws on one).
 */
export function stampWith(iso: string, fmt: (d: Date) => string): string {
  const d = parse(iso);
  return d ? fmt(d) : iso;
}
