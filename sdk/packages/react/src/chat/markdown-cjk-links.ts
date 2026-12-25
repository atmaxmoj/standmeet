// markdown-cjk-links.ts —— a bare address in a Chinese or Japanese sentence ends at the punctuation.
//
// GFM ends an autolink at a space, and knows only ASCII punctuation. Chinese puts no space after
// "，" or "。", so "https://site/writings，成稿在 …" became one link that opens a 404.
//
// The cut is at full-width punctuation only: an address may contain Chinese letters
// (zh.wikipedia.org/wiki/常识), and nobody writes "，" inside one.
//
// ponytail: text the link swallowed comes back as plain text, so **bold** glued to the punctuation
// with no space shows its asterisks. Fixing that needs a change in the GFM tokenizer.

interface MdNode {
  type: string;
  value?: string;
  url?: string;
  children?: MdNode[];
}

const STOP = '\\u3001-\\u3003\\u3008-\\u3011\\u3014-\\u301f\\uff01-\\uff0f\\uff1a-\\uff20\\uff3b-\\uff40\\uff5b-\\uff65\\u2018-\\u201d\\u2026';
const FIRST_STOP = new RegExp(`[${STOP}]`);
const ADDRESS = new RegExp(`(https?://[^\\s<${STOP}]+)`);

export function remarkCjkLinks() {
  return (tree: MdNode): void => walk(tree);
}

function walk(node: MdNode): void {
  if (node.children === undefined) return;
  node.children = node.children.flatMap(endAtPunctuation);
  node.children.forEach(walk);
}

function endAtPunctuation(node: MdNode): MdNode[] {
  const text = bareAddress(node);
  const at = text.search(FIRST_STOP);
  if (at === -1) return [node];
  // The url may carry a scheme the text does not (www.…), so it is cut from its end.
  const url = (node.url ?? '').slice(0, at - text.length);
  return [link(url, text.slice(0, at)), ...relink(text.slice(at))];
}

// bareAddress —— the text of a link that shows its own address; '' for every other node.
function bareAddress(node: MdNode): string {
  const text = node.type === 'link' ? node.children?.[0]?.value ?? '' : '';
  return (node.url ?? '').endsWith(text) ? text : '';
}

// relink —— the swallowed rest: text, with any further address in it a link again.
function relink(rest: string): MdNode[] {
  return rest.split(ADDRESS).filter((part) => part !== '')
    .map((part) => (ADDRESS.test(part) ? link(part, part) : { type: 'text', value: part }));
}

function link(url: string, text: string): MdNode {
  return { type: 'link', url, children: [{ type: 'text', value: text }] };
}
