// microsite-rig.ts —— build a microsite that **really uses the SDK** and put
// it live.
//
// Why the page source lives here rather than being pasted into each spec: the
// criterion is "the agent on the page is this code's agent", so this page must
// really take the SDK's path (`useChatSession` → take over an issued session →
// `/api/v1/agent/turn`). A page that just prints one line makes every assertion
// green while proving nothing ([[test-covers-block-not-face]]).
//
// Every assertable point on the page carries data-sm: the assertion is about what
// the page produces, not what it looks like.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';

const BACKEND = process.env['BACKEND_URL'] ?? 'http://localhost:8000';

// ASK_PAGE —— corpus index + an ask box. All three are real:
//   - `useStandMeet().fetchCorpusCards()` fetches the owner's published corpus
//     (what the reader sees is decided by the backend per role)
//   - `useChatSession()` takes the agent-turn path (taking over an issued session)
//   - `byoaiOffered()` decides whether to offer the "bring your own key" path
const ASK_PAGE = `
import { useEffect, useState } from "react";
import { StandMeetProvider, useStandMeet, useChatSession } from "@standmeet/sdk";
import { byoaiOffered, hasVisitorGrant } from "@standmeet/sdk-core";

function Ask() {
  const chat = useChatSession({ mode: "public", visitor_name: "reader" });
  const [draft, setDraft] = useState("");
  const answer = [...chat.messages].reverse().find((m) => m.role === "assistant");
  return (
    <div>
      <input
        data-sm="ask"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || draft.trim() === "") return;
          const t = draft; setDraft(""); void chat.send(t);
        }}
      />
      <div data-sm="answer">{answer ? answer.text : ""}</div>
      <div data-sm="error">{chat.error ?? ""}</div>
      <div data-sm="grant">{hasVisitorGrant() ? "on a code" : "no code"}</div>
      {byoaiOffered() ? <a data-sm="byok" href="/gate">bring your own key</a> : null}
    </div>
  );
}

// Hosted —— **实例自己在服务的那份素材**。地址是签名的、一小时过期，所以只能在
// 运行时取；素材挂在语料条目上，取它的路径就是「取那条笔记，读它的 assets」。
function Hosted() {
  const sm = useStandMeet();
  const path = new URL(window.location.href).searchParams.get("shot");
  const [asset, setAsset] = useState(null);
  useEffect(() => {
    if (!path) return;
    void sm.fetchWikiLanding(path)
      .then((n) => setAsset((n?.assets ?? []).find((a) => a.content_type.startsWith("image/")) ?? null))
      .catch(() => setAsset(null));
  }, [sm, path]);
  if (!asset) return <div data-sm="hosted-state">none</div>;
  return (
    <div>
      <div data-sm="hosted-state">ready</div>
      <img data-sm="hosted" src={asset.url} alt={asset.original_filename} />
      <div data-sm="hosted-name">{asset.original_filename}</div>
    </div>
  );
}

// Reader —— 打开语料里的一条。**这一页只能给出读者自己读得到的东西**：
// 取不到就明说取不到，不留一个说不清是"还没到"还是"不给你看"的空白。
function Reader() {
  const sm = useStandMeet();
  const path = new URL(window.location.href).searchParams.get("read");
  const [state, setState] = useState("idle");
  const [note, setNote] = useState(null);
  useEffect(() => {
    if (!path) return;
    setState("loading");
    void sm.fetchWikiLanding(path)
      .then((n) => { setNote(n); setState(n ? "open" : "denied"); })
      .catch(() => { setNote(null); setState("denied"); });
  }, [sm, path]);
  return (
    <section>
      <div data-sm="note-state">{state}</div>
      <div data-sm="note">{note ? note.title : ""}</div>
    </section>
  );
}

function Room() {
  const sm = useStandMeet();
  const [cards, setCards] = useState([]);
  useEffect(() => { void sm.fetchCorpusCards().then(setCards).catch(() => setCards([])); }, [sm]);
  return (
    <main>
      <h1 data-sm="marker">PAGE_IS_A_RENDERING</h1>
      <ol data-sm="corpus">
        {cards.map((c) => <li key={c.path} data-sm-title={c.title}>{c.title}</li>)}
      </ol>
      <Reader />
      <Hosted />
      <Ask />
    </main>
  );
}

export default function App() {
  return <StandMeetProvider baseURL=""><Room /></StandMeetProvider>;
}
`.trim();

async function pageAPI(
  request: APIRequestContext, csrf: string,
  method: 'get' | 'post' | 'put' | 'delete', path: string, data?: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await request[method](`${BACKEND}/api/admin/microsites${path}`, {
    headers: { 'X-Csrftoken': csrf },
    ...(data === undefined ? {} : { data }),
  });
  return { status: res.status(), body: await res.json().catch(() => ({})) as Record<string, unknown> };
}

// publishPage —— create → write source → build to a terminal state → go live.
// The build **must** reach built: a page that isn't live 404s, and a 404 turns
// every later assertion red for a different reason, a red that reads just like a
// real defect ([[red-in-the-wrong-place]]).
export async function publishPage(
  request: APIRequestContext, csrf: string, slug: string, source = ASK_PAGE,
  buildTimeoutMs = 180_000,
): Promise<void> {
  // Publishing may take buildTimeoutMs plus its requests; the test or hook calling this gets that
  // much more time, first thing. A caller on the default 30s (a beforeAll that a group timeout does
  // not cover) was cut off mid-poll while a 32s build was about to finish ("the build never settled").
  test.info().setTimeout(test.info().timeout + buildTimeoutMs + 30_000);
  await pageAPI(request, csrf, 'post', '/', { slug, title: slug });
  await pageAPI(request, csrf, 'put', `/${slug}/files`, { path: 'App.tsx', content: source });
  const started = await pageAPI(request, csrf, 'post', `/${slug}/build`);
  expect(started.status, 'start build').toBe(200);
  const id = started.body['build_id'] as string;
  let row: Record<string, unknown> = {};
  await expect.poll(async () => {
    row = (await pageAPI(request, csrf, 'get', `/builds/${id}`)).body;
    return (row['status'] as string | undefined) ?? 'pending';
    // 180s is a **queueing** budget: the sandbox builds one at a time, and
    // several cases in this family each need a real build.
  }, { timeout: buildTimeoutMs, message: 'the build never settled' }).toMatch(/^(built|failed)$/);
  const why = row['error_message'];
  expect(row['status'], typeof why === 'string' ? why : '').toBe('built');
  const live = await pageAPI(request, csrf, 'post', `/${slug}/live`, { build_id: id });
  expect(live.status, 'promote to live').toBe(200);
}

// queueBuild —— create → write source → "build", and stop there: returns the queued build's id
// without waiting for it. For a spec whose subject is what happens to that build next (who claims
// it, whether it survives its builder) rather than the page it produces.
export async function queueBuild(
  request: APIRequestContext, csrf: string, slug: string, source: string,
): Promise<string> {
  await pageAPI(request, csrf, 'post', '/', { slug, title: slug });
  await pageAPI(request, csrf, 'put', `/${slug}/files`, { path: 'App.tsx', content: source });
  const started = await pageAPI(request, csrf, 'post', `/${slug}/build`);
  expect(started.status, 'start build').toBe(200);
  return started.body['build_id'] as string;
}

// buildSettled —— queue a build of this source and wait for built or failed; never asserts which,
// for a spec whose subject is that a build fails (and says why) as much as that it succeeds.
export async function buildSettled(
  request: APIRequestContext, csrf: string, slug: string, source: string,
): Promise<{ id: string; status: string; error: string }> {
  const id = await queueBuild(request, csrf, slug, source);
  let row: Record<string, unknown> = {};
  await expect.poll(async () => {
    row = (await pageAPI(request, csrf, 'get', `/builds/${id}`)).body;
    return (row['status'] as string | undefined) ?? 'pending';
  }, { timeout: 300_000, intervals: [2000], message: 'the build never settled' }).toMatch(/^(built|failed)$/);
  const why = row['error_message'];
  return { id, status: String(row['status']), error: typeof why === 'string' ? why : '' };
}

// promoteBuild —— put a built build live.
export async function promoteBuild(
  request: APIRequestContext, csrf: string, slug: string, buildID: string,
): Promise<void> {
  const live = await pageAPI(request, csrf, 'post', `/${slug}/live`, { build_id: buildID });
  expect(live.status, 'promote to live').toBe(200);
}

// SHIPPED_HOMEPAGE —— the default homepage source, read from the very file the backend embeds
// (`//go:embed defaulthomepage/App.tsx`, owner/usecase/default_homepage.go). Never re-typed here:
// a spec whose subject is "the homepage the product ships" would silently stop testing that the
// moment a hand-written stub drifted from the real template ([[rigged-test-fed-the-answer]]).
const SHIPPED_HOMEPAGE = readFileSync(
  join(__dirname, '../../backend/internal/owner/usecase/defaulthomepage/App.tsx'), 'utf-8',
);

// seedDefaultHomepage —— make the reserved `home` page exist, live, from the shipped template —
// create → write → build → promote, the same four calls an owner's client makes.
//
// Claim does NOT create it any more (185c4321b: `/` renders DefaultHome from current code instead
// of freezing a starter template into the owner's storage), so a fresh instance has no `home` row
// at all: `/api/v1/homepage` and `/api/admin/microsites/home/build` both 404. Only a spec whose
// subject is the BUILT homepage needs this; a spec that just needs `/` to show the ask box gets
// that from DefaultHome with no seeding at all.
export async function seedDefaultHomepage(
  request: APIRequestContext, csrf: string,
): Promise<void> {
  // 300s rather than the shared 180s: this build bundles the SDK for real, and a loaded local
  // sandbox settles right at the 180s edge — a race whose red reads as "the homepage is broken".
  await publishPage(request, csrf, 'home', SHIPPED_HOMEPAGE, 300_000);
}

// setPageByoai —— whether this page lets readers bring their own key.
export async function setPageByoai(
  request: APIRequestContext, csrf: string, slug: string, allow: boolean,
): Promise<void> {
  const res = await pageAPI(request, csrf, 'put', `/${slug}/byoai`, { allow_byoai: allow });
  expect(res.status, 'set page byoai').toBe(200);
}

// setPageOpenWithoutCode —— whether a visitor without a code may open this page.
export async function setPageOpenWithoutCode(
  request: APIRequestContext, csrf: string, slug: string, open: boolean,
): Promise<void> {
  const res = await pageAPI(request, csrf, 'put', `/${slug}/open-without-code`, { open_without_code: open });
  expect(res.status, 'set page open-without-code').toBe(200);
}

// bindCodeToPage —— point a code at a page; an empty slug = unbind. onCodeGone is the choice the
// binding carries (what happens to the page when its last code is revoked); omitted = the default.
export async function bindCodeToPage(
  request: APIRequestContext, csrf: string, codeID: string, slug: string,
  onCodeGone?: 'trash' | 'keep',
): Promise<void> {
  const res = await request.patch(`${BACKEND}/api/admin/codes/${codeID}/microsite`, {
    headers: { 'X-Csrftoken': csrf },
    data: onCodeGone === undefined ? { slug } : { slug, on_code_gone: onCodeGone },
  });
  expect(res.status(), 'bind code to page').toBe(200);
  expect((await res.json() as { microsite_slug: string }).microsite_slug,
    'the receipt reads the binding back').toBe(slug);
}
