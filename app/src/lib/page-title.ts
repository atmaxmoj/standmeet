// page-title —— every page's <title> is "<page> — <owner>". The root layout's metadata template
// and a client view that names itself after load (the room, whose URL is rewritten in place;
// lib/use-document-title.ts) both read the one pattern here. A distinct title per route is what
// Next's route announcer reads out on a client-side navigation; a shared title made every
// navigation silent.

export function titleTemplate(name: string): string {
  return `%s — ${name}`;
}

export function siteTitle(page: string, name: string): string {
  return titleTemplate(name).replace('%s', page);
}
