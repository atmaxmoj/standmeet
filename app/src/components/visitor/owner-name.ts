// owner-name —— one naming rule on the visitor side. Sentences and buttons say the owner's first
// name ("Nora"); headings and by-lines say the full name ("Nora Newcomer"). The handle ("nora") is
// for addresses and codes; a sentence uses it only when the owner set no name.

export function ownerFirstName(name: string, handle: string): string {
  return (name.trim() || handle).split(/\s+/)[0] || handle;
}
