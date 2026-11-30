// ask-tier.ts —— who can ask with no code: one value every public page reads (round 15 D1).
//
// The fact behind it is the instance's `public_chat` ('true' | 'spent' | 'false' | ''), from
// /api/v1/instance. The root layout turns it into the two page metas the SDK chat reads
// (standmeet-public-chat, standmeet-page-byoai) once, for every page. Server components read the
// same instance field through askTier; client components read the metas through useAskTier
// (use-ask-tier.ts). Both go through askTier, so the pages cannot disagree.
//
//   open —— anyone can ask; the owner's AI answers.
//   key  —— anyone can ask with their own AI key (or a code); the owner's AI does not answer.
//   code —— only people with a code can ask.

export type AskTier = 'open' | 'key' | 'code';

// INSTANCE_OFFERS_OWN_KEY —— the instance's own pages offer a visitor's own key. The owner's
// switch for it (admin → account → "bring your own key") is not in /api/v1/instance, and the
// backend issues a byoai session whatever it says, so a public page cannot know it is off. When
// the instance reports that switch, read it here and every page follows.
const INSTANCE_OFFERS_OWN_KEY = 'true';

const OPEN: Readonly<Record<string, AskTier>> = { true: 'open' };
const KEY: Readonly<Record<string, AskTier>> = { true: 'key' };

// askTier —— the one rule. publicChat is the public_chat value; ownKey says whether the page offers
// a visitor's own key ('true' when it does).
export function askTier(publicChat: string, ownKey: string): AskTier {
  return OPEN[publicChat] ?? KEY[ownKey] ?? KEY[String(publicChat === 'spent')] ?? 'code';
}

// instanceAskTier —— the tier for a page the instance serves itself, from its public_chat.
export function instanceAskTier(publicChat: string): AskTier {
  return askTier(publicChat, INSTANCE_OFFERS_OWN_KEY);
}

// askMeta —— the page metas the SDK chat reads, emitted once by the root layout.
export function askMeta(publicChat: string): Record<string, string> {
  return {
    'standmeet-public-chat': publicChat === '' ? 'false' : publicChat,
    'standmeet-page-byoai': INSTANCE_OFFERS_OWN_KEY,
  };
}
