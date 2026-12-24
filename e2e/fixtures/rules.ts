// rules.ts —— the owner's writing rules, driven the way a client drives them: MCP tools only.
//
// Design: docs/design/writing-guides-and-rules.md.

import type { APIRequestContext } from '@playwright/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { findSetupToken, resetInstance } from '@/fixtures/instance';
import { callTool, initMCP } from '@/fixtures/mcp';

export interface Rule {
  id: string;
  kind: 'forbid' | 'require' | 'limit' | 'builtin';
  surfaces: string[];
  level: 'hard' | 'soft';
  message: string;
  spec: Record<string, unknown>;
  scope?: 'title' | 'body' | 'excerpt';
  lang?: string;
  enabled?: boolean;
}

export interface Finding {
  rule: string;
  level: string;
  scope: string;
  line: number;
  found: string;
  message: string;
  measured?: number;
}

export interface RulesReceipt { checked: number; soft: Finding[] }

export interface LogRow {
  rule: string; level: string; operation: string; surface: string;
  client: string; outcome: string; found: string; entry: string;
}

// Session —— one owner's signed MCP session.
export interface Session { api: APIRequestContext; token: string; sid: string }

interface OwnerSeed { email: string; password: string; handle: string; fullName: string }

// openSession —— a fresh instance, claimed, with a key that holds every scope.
export async function openSession(api: APIRequestContext, owner: OwnerSeed): Promise<Session> {
  resetInstance();
  await claim(api, findSetupToken(), owner);
  const { csrf } = await loginAPI(api, owner.email, owner.password);
  const token = await createAPIToken(api, csrf, 'rules');
  return { api, token, sid: await initMCP(api, token) };
}

export function tool<T>(s: Session, name: string, args: Record<string, unknown>): Promise<T> {
  return callTool<T>(s.api, s.token, s.sid, name, args);
}

// refusal —— the error text of a tool call that must fail; '' when it succeeded.
export function refusal(s: Session, name: string, args: Record<string, unknown>): Promise<string> {
  return tool(s, name, args).then(() => '', (e: Error) => e.message);
}

export function setRule(s: Session, rule: Rule): Promise<Rule> {
  return tool<Rule>(s, 'rules.set', { ...rule });
}

export async function wikiTitles(s: Session): Promise<string[]> {
  const { items } = await tool<{ items: { title: string }[] }>(s, 'corpus.list', { genre: 'wiki' });
  return items.map((e) => e.title);
}

export async function ruleLog(s: Session, rule: string): Promise<LogRow[]> {
  return (await tool<{ items: LogRow[] }>(s, 'rules.log', { rule })).items;
}
