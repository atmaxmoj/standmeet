// ReaderShell —— the one shell every reading surface wears (/wiki, /writings, /output): top bar +
// session strip + left tree + body + right-rail chat, **mounted once in the section's layout, stable
// across articles**.
//
// It is the wiki's shell, lifted out as is (owner, 2026-11-30: "layout都改成通用的吧，别散弹了 … 以wiki
// 为准"). Before, /wiki had this shell while an essay ended in a follow-up form under the body plus a
// floating dock, a finished piece did the same, and the essay index drew its own tree column: three
// layouts for one kind of page.
//
// Why a layout and not per page: Next keeps the layout and only swaps the page when moving between
// siblings, so the tree does not refetch ("the tree flashing") and the chat keeps its conversation.
// The shell is fixed and only the body column scrolls, so the top bar and tree stay put:
//   top bar + session strip — does not scroll
//   tree                    — scrolls on its own (when taller than the viewport)
//   body                    — scrolls on its own
// The tree derives its highlight from the URL, never from a prop the page passes (that would make the
// layout change with the current article — back to re-rendering per article).

import type { ReactNode } from 'react';

import { ConsentBanner } from '@/components/monitor/ConsentBanner';
import { SiteTopBar, type Section } from '@/components/page/SiteTopBar';
import { ReaderChat } from '@/components/visitor/ReaderChat';
import { ReaderScrollKeeper } from '@/components/visitor/ReaderScrollKeeper';
import { ownerFirstName } from '@/components/visitor/owner-name';
import { SessionStrip } from '@/components/visitor/SessionStrip';
import { fetchInstance } from '@/lib/api/instance';

import styles from '@/components/visitor/ReaderShell.module.css';

// READER_SCROLLER —— the id of the one element a reader scrolls: the article column. The scroll
// keeper records and restores its position (a reload keeps the place).
const READER_SCROLLER = 'reader-scroll';

// tree —— the section's left tree; a section without one (/output: no index lists finished pieces)
// passes none, and the body stays centered on the viewport either way.
export async function ReaderShell({ section, tree, children }: {
  section: Section; tree?: ReactNode; children: ReactNode;
}) {
  const instance = await fetchInstance();
  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      <SiteTopBar handle={instance.handle} section={section} />
      <SessionStrip />
      <div className={`flex-1 flex min-h-0 relative ${styles['shell']}`}>
        {/* Tree: absolutely positioned, takes no layout width — the body is therefore centered on the
            **viewport**, not in whatever's left after the tree. Its width = the margin itself (see
            ReaderShell.module.css). It doesn't render when the margin is under 260px. */}
        {tree === undefined ? null : <aside className={styles['rail']} data-testid="wiki-toc">{tree}</aside>}
        {/* pb clears the chat bar pinned to the viewport bottom on a narrow screen; on a wide one the
            chat is the right rail (not a bottom bar), so no bottom padding is needed. */}
        <ReaderScrollKeeper scrollerId={READER_SCROLLER} />
        <main
          id={READER_SCROLLER}
          className={`sm-wiki-scroll flex-1 min-w-0 overflow-y-auto ${styles['main']}`}
          data-testid="wiki-scroll"
        >
          <div className="sm-span-10 max-[1699px]:pb-24 min-[1700px]:pb-0">{children}</div>
        </main>
        {/* Right rail "ask the AI," symmetric with the tree on the left (ReaderChat: wide → this rail;
            narrow → a bar pinned to the bottom). Mounted here so the conversation survives moving
            between articles. */}
        <ReaderChat ownerName={ownerFirstName(instance.name, instance.handle)} />
      </div>
      {/* Consent last: window-wide at the bottom, stacked above the narrow chat bar. */}
      <ConsentBanner />
    </div>
  );
}
