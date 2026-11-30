// tier-tone —— the one map from "who can read it" to a text tone. Weight goes up with reach:
// only me = faint, people with a code = muted, everyone = ink. Accent and acid are for state
// (the primary action, errors, the selected item), so neither is a tier colour.
//
// Every list that shows a tier (notes, essays, outputs, the outputs intro) reads this map.

export type Reach = 'me' | 'codes' | 'all';

export const TIER_TONE: Record<Reach, string> = {
  me: 'text-(--color-faint)',
  codes: 'text-(--color-muted)',
  all: 'text-(--color-ink)',
};
