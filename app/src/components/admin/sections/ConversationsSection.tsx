// ConversationsSection —— /admin/conversations, "who came". A sentence first, then each conversation
// in plain words (when · who and how they got in · how it went · read it), then the meetings they
// booked. One conversation opens as a transcript that shows which notes the answers used.
// ?code=ACME-3K2 filter goes through the URL query.

'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { HoldSkeleton, ListPane } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { totalLabel } from '@/lib/state/create-paged-store';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { PublicConversationPolicyPanel } from '@/components/admin/sections/conversations/PublicConversationPolicyPanel';
import { ConvTranscriptModal } from '@/components/admin/sections/conversations/ConvTranscriptModal';
import { GhostTelemetryPanel } from '@/components/admin/sections/conversations/GhostTelemetryPanel';
import { ConvHeadline, ConvList } from '@/components/admin/sections/conversations/ConvList';
import { ListSkeleton } from '@/components/skeletons/ListSkeleton';
import { useConversations, type ConversationsHook } from '@/lib/admin/use-conversations';

export function ConversationsSection() {
  const t = useTranslations('adminAccess');
  const tv = useTranslations('adminShell.visitWords');
  const params = useSearchParams();
  const filterCode = params.get('code') ?? undefined;
  const hook = useConversations(filterCode);
  return (
    // One root, not a fragment: the shell makes each of its children a subgrid.
    <div>
      <SectionHeader
        kicker={tv('kicker')}
        slug="conversations"
        count={totalLabel(hook.total, (count) => t('conversations.count', { count }))}
      />
      <FilterChip code={filterCode} />
      <ConvHeadline hook={hook} />
      <ConvBody hook={hook} />
      <div className="col-span-full grid grid-cols-subgrid mt-12">
        <PublicConversationPolicyPanel />
        <GhostTelemetryPanel />
      </div>
      {hook.transcript && (
        <ConvTranscriptModal
          transcript={hook.transcript}
          onClose={hook.closeTranscript}
        />
      )}
    </div>
  );
}

// FilterChip —— the list narrowed to one code, and the way back to everyone.
function FilterChip({ code }: { code: string | undefined }) {
  const t = useTranslations('adminShell.visitWords');
  return code ? (
    <div
      data-testid="conv-filter-chip"
      className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted) mb-3 flex items-baseline gap-3"
    >
      <span>{t('onlyCode', { code })}</span>
      <Link href="/admin/conversations" className="sm-hit inline-flex items-center text-(--color-ink) underline underline-offset-4 hover:decoration-2">
        {t('showEveryone')}
      </Link>
    </div>
  ) : null;
}

function ConvBody({ hook }: { hook: ConversationsHook }) {
  return (
    <ListPane
      status={hook.status}
      count={hook.rows.length}
      empty={<EmptyState />}
      // sm-hold: the bookings and the policy wait under the loading list, so it never pushes them down.
      skeleton={<HoldSkeleton><ListSkeleton count={6} /></HoldSkeleton>}
    >
      <ConvList hook={hook} />
      <LoadMore page={hook.page} testid="conversations-load-more" />
    </ListPane>
  );
}

function EmptyState() {
  const t = useTranslations('adminShell.visitWords');
  return (
    <p className="font-serif text-body italic text-(--color-muted) mt-8 lg:col-span-7">
      {t('empty')}
    </p>
  );
}
