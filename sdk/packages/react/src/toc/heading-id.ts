// heading-id.ts —— the one place a section title becomes the id its entry links to, for a microsite's
// <Section> and for a Markdown heading alike.

// `sec-`: a title may be any word, and a page has ids of its own ("main", "toc").
const PREFIX = 'sec-';

// headingId —— letters and digits of any script stay, the rest is a dash; a title already `taken`
// on the page gets a number. The new id is added to `taken`.
export function headingId(title: string, taken: Set<string>): string {
  const words = title.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? ['section'];
  return unusedId(PREFIX + words.join('-'), taken);
}

export function unusedId(base: string, taken: Set<string>): string {
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  taken.add(id);
  return id;
}
