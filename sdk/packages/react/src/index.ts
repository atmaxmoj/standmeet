// @standmeet/sdk (React) —— the one chat, and the client around it.
//
// The chat lives here and only here (docs/design/sdk-chat-inheritance.md): the engine, the
// transcript, the composer, the dock. The app renders it; a microsite renders it (<AgentWidget>,
// <Agent>); the embed renders it. A chat feature is written in src/chat and every surface has it.
// Styles: import '@standmeet/sdk/styles.css' once.

import './chat/chat.css';
import './lang-switch.css';
import './posts/posts.css';
import './widgets/widgets.css';

export { StandMeetProvider, useStandMeet } from './provider.js';

// The chat —— surfaces.
export { Agent } from './chat/Agent.js';
export type { AgentProps, AgentLayout } from './chat/Agent.js';
export { ChatTranscript, ChatProgress } from './chat/ChatTranscript.js';
export { LiveTranscript } from './chat/LiveTranscript.js';
export { Composer, tryVisible } from './chat/Composer.js';
export { FloatingChatDock } from './chat/FloatingChatDock.js';
export { ChatMarkdown, CORPUS_REMARK_PLUGINS } from './chat/markdown.js';
// A declared table of contents (docs/design/toc.md): in a microsite, and in Markdown.
export { Doc, Section, Sub, Toc } from './toc/Doc.js';
export type { DocProps, SectionProps } from './toc/Doc.js';
export { rehypeToc, TOC_COMPONENTS } from './toc/rehype-toc.js';
export { ChatLangProvider } from './i18n.js';
export {
  escapeCurrencyDollars, isMermaidCode, mermaidSource, promoteDisplayMath,
} from './chat/markdown-helpers.js';
export { MermaidBlock } from './chat/MermaidBlock.js';
export { TikZBlock } from './chat/TikZBlock.js';
export { DiagramDiagnostics } from './chat/diagram-diagnostics.js';
// The chat —— state.
export { useChatController, useChatRoomDerived, type ChatRoomDerived } from './chat/chat-controller.js';
export { usePinToBottom } from './chat/pin-to-bottom.js';
export { useChat } from './chat/use-chat.js';
export type { SessionMode, ChatState as ChatEngineState } from './chat/use-chat.js';
export { seedEphemeralStores } from './chat/use-chat-restore.js';
export {
  useVisitorSessionStore, bindVisitorSessionSync, peekStoredSession, useVisitorChatAvailable,
  useIsQuotaExhausted, takeEndedSession,
} from './chat/session-store.js';
export type { VisitorSession } from './chat/session-store.js';
export { persistSession, loadStoredSession, clearStoredSession } from './chat/stored-session.js';
export type { StoredVisitorSession } from './chat/stored-session.js';
export { usePendingCodeStore } from './chat/use-pending-code-store.js';
export { clearAndPreserveCode } from './chat/session-recovery.js';
export { issueCodeSession, issueBYOAISession, setChatBaseURL } from './chat/api.js';
export type { IssueCodeSessionInput, IssueBYOAISessionInput } from './chat/api.js';
// A corpus item's public address (one home) and the reader's language carried along it.
export { corpusHref, citationHref } from './chat/href.js';
export type { CorpusGenre, CorpusRef } from './chat/href.js';
export { isCorpusPath, withLang, ReaderLangProvider } from './chat/reader-lang.js';

// For an author drawing their own chat: the chat as plain state + its answer renderer.
export { useChatSession } from './use-chat-session.js';
export type { ChatMessage, ChatState, ChatTool } from './use-chat-session.js';
export { useMicrositeStore } from './use-microsite-store.js';
// SiteWiki —— a microsite that reads like a wiki, kept in the microsite's own store.
export { SiteWiki, SiteWikiLink, SiteWikiProvider, SiteWikiTree } from './site-wiki/SiteWiki.js';
export type { SiteWikiProps } from './site-wiki/SiteWiki.js';
export { SiteWikiPage } from './site-wiki/page.js';
export type { SiteWikiPageProps } from './site-wiki/page.js';
export { useSiteWiki, useHashPath } from './site-wiki/use-site-wiki.js';
export type { PageDraft, SiteWikiData } from './site-wiki/use-site-wiki.js';
export type { WikiPage, WikiVersion, WikiFolder } from './site-wiki/model.js';
export type { MicrositeStore } from './use-microsite-store.js';
export { MicrositeStoreError } from '@standmeet/sdk-core';
export type { InsertedDoc, MicrositeDoc, StoredDoc } from '@standmeet/sdk-core';
export { AnswerText } from './AnswerText.js';
export type { AnswerTextProps } from './AnswerText.js';
export { usePageLang, usePageTheme } from './page-prefs.js';
export { LangMenu, LangSwitch, LANG_LABELS } from './LangSwitch.js';
export type { LangMenuOption, LangMenuProps, LangSwitchProps } from './LangSwitch.js';
export { chooseLang, chosenLang } from './visitor-lang.js';
export type { PageTheme } from './page-prefs.js';

// Site widgets —— the central, managed drop-in blocks a microsite composes (corpus browser,
// agent entry, gate CTA, nav to the owner's other pages). See src/widgets/.
export {
  CorpusWidget, AgentWidget, GateWidget, PageNavWidget, AssetWidget, BlockWidget, useBlockTool,
} from './widgets/index.js';
export type {
  CorpusWidgetProps, AgentWidgetProps, GateWidgetProps, PageNavWidgetProps, AssetWidgetProps,
  BlockWidgetProps, UseBlockTool,
} from './widgets/index.js';

// Posts —— the owner's timeline: what the reader's session may see, newest first.
export { Posts } from './posts/Posts.js';
export { usePosts } from './posts/use-posts.js';
export type { UsePosts } from './posts/use-posts.js';
export type { Post } from '@standmeet/sdk-core';

// agent-core React glue + browser adapters (H.10: the loop lives in the
// backend; the browser only uses the prompt source + agent-turn streamer)
export {
  httpPromptSource, httpAgentTurnStreamer, httpTurnRecovery,
} from './agent-adapters.js';
export type {
  HttpPromptSourceOptions, HttpAgentTurnStreamerOptions,
  HttpBYOAIHeaders, HttpTurnRecoveryOptions,
} from './agent-adapters.js';
