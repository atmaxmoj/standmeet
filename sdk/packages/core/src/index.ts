// @standmeet/sdk-core —— headless API client + SSE parsing + public types.
// Shared by @standmeet/sdk (the React wrapper) and @standmeet/embed (the Web
// Component wrapper); can also be consumed directly by Node / Deno
// server-side code.

export { createClient, MicrositeStoreError } from './client.js';
export type {
  BYOAIHeaders,
  CallToolResult,
  ClientOptions,
  FetchPostsOptions,
  InsertedDoc,
  IssueSessionInput,
  MicrositeDoc,
  StandMeetClient,
  StoredDoc,
  SystemPromptSource,
  TurnMsg,
} from './client.js';
export { readSSE } from './sse.js';
export { SESSION_COOKIE } from './session-cookie.js';
export { isRetrievalTool } from './tool-shape.js';
export { pageCardTheme } from './card-theme.js';
// byoai —— the visitor's own key: encrypted browser storage + the per-turn header envelope.
export {
  keyStorageAvailable, storeBYOAI, forgetBYOAI, readBYOAIVaultMeta, readBYOAICredFull, wrapBYOAIKey,
} from './byoai.js';
export type { BYOAIVaultMeta, BYOAICredFull } from './byoai.js';
export { PRESETS, lookupPreset } from './presets.js';
export type { InferencePreset } from './presets.js';
export type { CardTheme } from './card-theme.js';
// grant —— the grant the visitor already holds. A microsite adopts it
// rather than opening a fresh anonymous session of its own.
export {
  adoptStoredSession, hasVisitorGrant, adoptedDockButtons, pageAllowsBYOAI, byoaiOffered,
  publicSearchEnabled, publicChatEnabled, publicChatSpent, pageDocContext,
  VISITOR_SESSION_STORAGE_KEY,
} from './grant.js';
export type { AdoptedSession, AdoptedDockButton, AdoptedToolSpec } from './grant.js';
// parseAnswerText —— the half shared by both rendering faces (F-O-8):
// parsing lives here, rendering is implemented separately by each.
export { parseAnswerText } from './answer-text.js';
export type { AnswerSpan, AnswerParagraphs } from './answer-text.js';

export { withoutTocMark } from './toc-mark.js';

// CorpusWidget query language (subtree / sort / limit).
export { parseCorpusQuery, applyCorpusQuery } from './corpus-query.js';
export type { CorpusQuery } from './corpus-query.js';
export { classifySkew } from './version-skew.js';
export type { SkewVerdict, SkewResult } from './version-skew.js';
export type {
  CorpusCard,
  MicrositeLink,
  Post,
  PostsPage,
  PublicOwnerView,
  WikiLandingView,
  LanguageOption,
  OutputLandingView,
  PublicSessionResponse,
  PublicSessionBlock,
  PublicSessionToolSpec,
  PublicSessionDockButton,
  SSEEvent,
  SSETokenEvent,
  SSEDoneEvent,
  SSEErrorEvent,
  CitedRef,
  DocContext,
  SessionMode,
} from './types.js';
