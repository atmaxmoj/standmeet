// dashboard-view —— the dashboard's **presentation-layer data**: turns stats
// that "might not have loaded yet" into values a screen can render directly.
//
// Why this must live in lib and not in the component (F-L-52):
// That screen used to say `↑ 0 total`, `at zero`, `0 entries · total`,
// `nothing new in 14d`, and, worst of all, "Nothing pending — corpus is
// current." — all on the same frame as `loading…`. The big numbers honestly
// printed `—`, while **every sentence grown from those numbers** was
// asserting zero.
//
// The fix isn't sprinkling `loading &&` throughout the component (that's
// still discipline, not a structural fix). This file does one thing:
// **when there's no number, it doesn't even generate the "sentence"** — the
// component just gets `undefined`, and has nothing to render. The
// presentation layer holds to cyclo ≤ 3 + bans if, so branching can only
// live here.

import type { ActionItem, DashboardStats } from '@/lib/admin/use-admin-dashboard';
import { allActionItems } from '@/lib/admin/use-admin-dashboard';

// needsItems —— the "needs your hand" cell. **undefined and an empty array
// are not the same thing**: an empty array says "everything's been
// reviewed, nothing to do", undefined says "not known yet".
// The owner can call it done on the former, not on the latter.
export function needsItems(s: DashboardStats | null): ActionItem[] | undefined {
  return s ? allActionItems(s).filter((i) => i.count > 0) : undefined;
}
