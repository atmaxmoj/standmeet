// chip-styles —— assembles the Chip's class string.

export type ChipTone = 'neutral' | 'private';

const TONE_CLS: Record<ChipTone, string> = {
  neutral: 'text-(--color-muted) border-(--color-rule)',
  private: 'text-(--color-ink) border-(--color-ink)/50',
};

const ACTIVE_CLS = 'bg-(--color-ink) text-(--color-paper) border-(--color-ink)';
const BASE =
  'inline-flex gap-1 px-2 py-1 border rounded-sm ' +
  'mono text-meta tracking-[0.04em] lowercase';

// A clickable chip is a control: `sm-hit` makes it 44px tall on a touch screen, and `items-center`
// keeps its text in the middle of that height.
const CLICKABLE_CLS = ' sm-hit items-center cursor-pointer hover:border-(--color-ink) transition-colors';

export function resolveChipClass(
  tone: ChipTone = 'neutral', active = false, clickable = false,
): string {
  const tint = active ? ACTIVE_CLS : TONE_CLS[tone];
  const hover = clickable ? CLICKABLE_CLS : ' items-baseline';
  return `${BASE} ${tint}${hover}`;
}
