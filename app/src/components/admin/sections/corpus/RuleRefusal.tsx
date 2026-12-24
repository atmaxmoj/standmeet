// RuleRefusal —— a save one of the owner's hard writing rules refused, said next to the editor. The
// backend's text lists every finding with its place, the rule's id, what was found and the rule's
// own instruction, one per line; it is shown as it is, with its line breaks. Any other failure is
// not this component's to show.

import { APIError } from '@/lib/api/api-error';

function refusalText(failure: unknown): string | null {
  return failure instanceof APIError && failure.code === 'rule_violation' ? failure.message : null;
}

export function RuleRefusal({ failure, testid }: { failure: unknown; testid: string }) {
  const text = refusalText(failure);
  return text === null ? null : (
    <p role="alert" data-testid={testid} className="mono text-small text-(--color-accent) whitespace-pre-wrap">
      {text}
    </p>
  );
}
