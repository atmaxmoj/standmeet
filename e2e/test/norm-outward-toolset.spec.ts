// norm-outward-toolset.spec.ts -- [outward] the **tools/list toolset golden**
// for owner-facing self-managed MCP handles (the real MCP client discovery
// path).
//
// This guards the tool list tools/list actually returns when the owner
// connects with a real MCP client (Claude Desktop / Cursor). It is **a
// different path** from norm-outward-handles.spec.ts (which goes through
// diag/registry to check block ids):
//   - the registry path: is the block registered correctly (an
//     in-process view).
//   - this path: is the tool serialized, transported over HTTP, and
//     discovered by the client -- **can it actually be used**.
//
// Why this is a separate spec: tools/list marshals the InputSchema of
// **every** tool in one shot. If any single tool's InputSchema is bad JSON,
// the whole marshal fails -> an empty body is returned -> the client
// discovers zero tools (owner MCP becomes entirely unusable). This is a bug
// that really happened historically (skill_create's schema misused Go string
// concatenation `"+` inside a backtick raw string). The Go side has
// schema_valid_test as a backstop; this spec pins down "a real client can
// discover the complete toolset" at the e2e level.
//
// golden = every owner_only tool: the ops declared with fp.OwnerAction() /
// fp.OwnerRead() on the host side, plus the ones a block plugin or a
// supplier manifest declares for itself. This spec goes red when an owner
// tool is added or removed -- that's **deliberate**: it forces you to update
// the toolset expectation in sync.
//
// No count is written down here on purpose. The count was wrong every time it
// was quoted (143 while the list held 154), and a number nobody can check from
// the list below is a second fact with its own drift.
//
// WARNING: **this hand-written list has gone stale for the third time now**
// (F-P-6). It's a checker that "requires someone to remember to update it" --
// and the same fact already has a home that never forgets:
// `internal/infra/paritymanifest` is the single source of truth for owner
// blocks, and `server.New` checks it against both live facades at
// startup, panicking on mismatch.
// This is yet another copy, and whoever copies it will one day forget and
// let it silently drift. See F-P-6 for the structural fix: derive the
// expectation **from the manifest** instead of hand-writing it
// ([[structure-means-no-responsibility-class]]).
//
// **Owner tools have three sources**, not two: hardcoded on the host side,
// contributed by block plugins, and **`owner_ops:` declared in a
// supplier manifest**. The third source was added later (F-C-16's
// suppliers.calendar_check), and that change never updated this golden --
// so this spec has been red ever since, unnoticed until owner-mcp was driven
// manually and its tools were counted by hand.

import { test, expect } from '@/fixtures/test';

import { claim, createAPIToken, login as loginAPI } from '@/fixtures/admin';
import { resetInstance, findSetupToken } from '@/fixtures/instance';
import { initMCP, listTools } from '@/fixtures/mcp';

const OWNER = {
  email: 'norm-toolset@example.com', password: 'correct-horse-battery-staple',
  handle: 'normtoolset', fullName: 'Norm Toolset Owner',
};

// GOLDEN -- tools/list must return exactly these owner tools (compared
// after sorting; ordering noise is decided by mcp-go's registration order,
// which is out of this spec's responsibility). Once facade-parity debt was
// fully paid off (56 -> 0): every admin-facade owner block has an
// owner-MCP twin tool. Adding/removing an owner tool must update this golden
// in lockstep.
const GOLDEN_TOOLSET: readonly string[] = [
  // me / seo / codes
  'me',
  // wiki / output are merged into one op (genre is a parameter) -- the admin
  // panel has long been a single route for this.
  //
  // seo.set_entry_seo is the ONLY seo.* tool left. The global site-SEO settings
  // (seo.get_settings / seo.stats / seo.update_settings) were removed in
  // 7037a434e: **SEO follows each microsite**, and is set through
  // microsite.set_seo further down. Their absence here is the design, not drift.
  'seo.set_entry_seo',
  'codes.create', 'codes.revoke', 'codes.update_quotas',
  // codes.rotate -- leak recovery: a new STRING on the same code id. Embeds and
  // application rows keyed on the id keep working; every distributed copy of the
  // old string (a résumé QR, a shared ?code= link) stops.
  'codes.rotate',
  // codes.set_slug -- the owner renames the code's landing path (/c/<slug>).
  'codes.set_slug',
  'codes.list', 'codes.counts', 'codes.list_members', 'codes.set_expiry',
  'codes.list_denials', 'codes.add_denial', 'codes.remove_denial',
  // These four used to exist only on the admin panel (waypoints read/write /
  // ghost-evidence / revoking corpus entirely), with neither an MCP twin nor
  // an entry in the ledger. After moving into the convergence point, both
  // facades owe them at once.
  'codes.set_corpus_denials', 'codes.set_ghost_evidence',
  // codes.set_microsite -- which page opens when this code is scanned
  // (a page is one rendering of a code).
  'codes.set_microsite',
  // codes.set_bundle -- attach / switch / clear the group of blocks an ALREADY-ISSUED code
  // carries (blocks-admin-coverage.md G1). Same reach as codes.create's bundle field, so the
  // owner can rebind a live code from the MCP without revoking it.
  'codes.set_bundle',
  'codes.waypoints', 'codes.set_waypoints',
  // codes.set_model -- a code pins its own model over its provider's default (ca0dd3e09, 2026-11-11).
  'codes.set_model',
  // features.* -- a feature pins its own model, reusing its provider's key (e7a8b6b0b, 2026-11-13).
  'features.set_model', 'features.list_models', 'features.clear_model',
  // corpus -- genre is a **parameter**, not three separate tool sets: before
  // normalization there were 11 tools here
  // (raw_dump / list_recent_{raw,wiki,output} / update_{wiki,output} /
  //  delete_{wiki,output} / promote_to_wiki / promote_wiki_to_output / corpus_get_entry),
  // and MCP couldn't create a wiki entry or edit a raw one -- those four gaps
  // got filled automatically once genre collapsed into one parameter.
  'subjectivity_write',
  'corpus.list', 'corpus.get', 'corpus.search',
  'corpus.create', 'corpus.update', 'corpus.delete', 'corpus.promote',
  // The trash a delete lands in (90 days), and the way back.
  'corpus.trash', 'corpus.restore',
  // The navigation projection (v0.1.130): the visitor agent's read tools, for the owner too.
  'corpus.map', 'corpus.resolve', 'corpus.peek', 'corpus.grep', 'corpus.links',
  // check_i18n -- inspects the multilingual structure without writing. The
  // owner's AI queries it once before writing a note with `> [!i18n]`, and
  // gets back the same diagnostic corpus.create would use to reject it (if
  // the two checks used separate logic, "checked out fine but still couldn't
  // write" would eventually happen, and the agent would just keep retrying).
  'corpus.check_i18n',
  // Assets -- **any genre** can carry an image / attachment / hero. There
  // used to be only one path for attaching an image (submitting the inline
  // image URL together with the form when writing a writing entry), so
  // "asset" wasn't its own thing, and there was no way at all for a raw
  // entry to carry an image. Now it's its own step: assets.upload first to
  // get an id, then reference standmeet-asset:<id> in the body, or set it as
  // the hero image.
  // assets.delete -- uploading the wrong one has to be undoable. With only
  // "attach" and no "detach", the owner's only recourse would be deleting
  // the whole entry.
  'assets.upload', 'assets.delete',
  // chat / conversations / prompts / roles
  // After both facades share one transcript payload, the op that reads it is
  // named conversations.get (chat.show_grounding was just the MCP side's old name).
  'conversations.list', 'conversations.get', 'conversations.ghost_telemetry',
  // how codeless (public/byoai) conversations are kept: saved or not + scheduled prune.
  'conversations.public_policy_get', 'conversations.public_policy_set',
  'prompt_create', 'prompt_list', 'prompt_delete', 'prompt_update', 'prompts.get',
  // providers -- the owner's provider registry. **No providers.create**:
  // creating one requires the raw API key, and MCP is a pure JSON tool
  // surface that doesn't carry secrets (same reasoning as ai_provider.set --
  // see owner/ops). List / update / set-default / delete never touch the
  // secret, so both facades get them.
  // providers.list_models -- takes this provider's stored key and asks it
  // "what models do you have" (F-R-11). Read-only, never touches the secret:
  // the key is stored encrypted, decryption only happens at the composition
  // root, and this surface only ever receives model names.
  'providers.list', 'providers.update', 'providers.set_default', 'providers.delete',
  'providers.list_models',
  // provider health -- "check this one now" (one one-token request) and the switch for the daily
  // check and its mail. Neither touches the key's plaintext.
  'providers.probe', 'provider_alerts.get', 'provider_alerts.set',
  // provider fallback -- the owner's rules for a provider that cannot answer, and the dry run.
  'fallback.get', 'fallback.set', 'fallback.explain',
  'role_create', 'role_list', 'role_delete', 'role_update', 'roles.get',
  'roles.set_dock_buttons',
  // writing rules -- what the instance checks on each write, the dry run, the log of what the
  // gate did, and the audit of entries stored before a rule (docs/design/writing-guides-and-rules.md)
  'rules.list', 'rules.check', 'rules.log', 'rules.audit', 'rules.set', 'rules.delete',
  // a long text in parts -- a hosted model cannot send one whole in a call: outline, one section,
  // and a patch that carries only what changes (corpus entries and writings, one flow)
  'corpus.outline', 'corpus.get_section', 'corpus.patch',
  'writings.outline', 'writings.get_section', 'writings.patch',
  // mcp servers / skills / blocks
  // mcp_server_check -- the only thing you can ask once registered: does that
  // server respond, and what tools does it have. Without it, the only
  // evidence on an ext-MCP row is the URL the owner pasted in themselves
  // (F-D-8).
  'mcp_server_create', 'mcp_server_list', 'mcp_server_check', 'mcp_server_delete',
  'mcp_server_grant_dep',
  // skill_update -- added on 2026-08-22 alongside "the owner can grant a
  // supplier's interface out", and **this golden did not get updated at the
  // same time** (the third time now -- see the file header).
  'skill_create', 'skill_update', 'skill_list', 'skill_delete', 'skill_set_enabled',
  // skills.* -- the independent, versioned skill subsystem agents pull (5fc36b126, 2026-10-22).
  'skills.create', 'skills.get', 'skills.list', 'skills.update', 'skills.delete',
  'blocks.list', 'blocks.set_enabled', 'blocks.delete',
  // blocks / bundles -- added 2026-09-10 with the block model. Installing a block and
  // grouping blocks into a bundle are owner operations, so they reach the owner's MCP
  // client the same way the panel reaches them: the owner's AI can assemble a
  // recruiter bundle and issue a code against it without opening the admin at all.
  //
  // There is no `blocks.uninstall`: `blocks.delete` already uninstalls an owner-installed
  // block (blockOps.Delete branches on ownerInstalled), and the second verb reached
  // Assembly.Uninstall directly, skipping the built-in refusal.
  'blocks.install',
  // blocks.marketplace_install -- install a dsh block from the npm-backed marketplace by its
  // package id (fetch tarball, verify the dsh.bundle.patch marker, mount under OriginMarketplace).
  'blocks.marketplace_install',
  // blocks.marketplace_search -- search the dsh block marketplace (npm, @deepseek-ai/
  // cordis-plugin-* / koishi-plugin-*) by query.
  'blocks.marketplace_search',
  // blocks.graph -- the dependency graph (provides/requires + what relies on each block); the
  // fiber view draws it and locks the Active toggle while something relies on a block.
  'blocks.graph',
  // warnings.list -- standing block-lifecycle warnings (data loss on uninstall-with-data),
  // surfaced in admin.
  'warnings.list',
  'bundles.list', 'bundles.create', 'bundles.delete',
  'bundles.add_block', 'bundles.remove_block',
  // bundles.set_includes / delete_by_id -- the additive-ACL surface (access-control.md):
  // a bundle includes other bundles by reference (a code resolves to the recursive union),
  // and a bundle is deletable by id. add_block doubles as set-the-whole-list by id.
  'bundles.set_includes', 'bundles.delete_by_id',
  // writings
  // save is still writing_create (the multipart half hasn't moved -- see the
  // note in res_writings.go); the other four are named writings.* uniformly
  // by resource after moving into the convergence point.
  'writing_create',
  'writings.list', 'writings.publish', 'writings.unpublish', 'writings.delete',
  // microsite
  'microsite.create', 'microsite.list', 'microsite.get_build',
  'microsite.write_file', 'microsite.get_draft', 'microsite.build', 'microsite.delete',
  'microsite.trash', 'microsite.restore',
  'microsite.promote_to_staging', 'microsite.promote_to_live',
  'microsite.rollback',
  'microsite.unpublish',
  // microsite.rename -- change a page's /p/<slug> address. Bound access codes
  // follow the rename; the reserved `home` slug can be neither source nor target.
  'microsite.rename',
  // microsite.set_seo -- the successor to the removed global SEO settings: SEO
  // follows each microsite, injected into that page's served <head>.
  'microsite.set_seo',
  // retention.* -- the ephemeral clock shared by an assessment, its microsite and code
  // (docs/design/job-loop-retention.md): pin it, restore it after a clearing.
  'retention.pin', 'retention.restore',
  // assets.* -- the global asset pool (Resources -> Assets): list it, upload straight into it
  // (no corpus entry needed), see who references an asset, and delete one (refused while a
  // corpus entry / microsite still uses it).
  'assets.list', 'assets.pool_upload', 'assets.references', 'assets.pool_delete',
  'assets.trash', 'assets.restore',
  // microsite.set_byoai -- whether this page allows readers to bring their
  // own key (voided once a code is attached, which then decides instead).
  'microsite.set_byoai',
  // microsite.set_open_without_code -- "open without an access code", per page (2026-09-28).
  'microsite.set_open_without_code',
  // microsite.set_store_writable / store_docs / store_delete_doc / store_clear -- the
  // page's data store (Resources -> Data): open it to visitor writes, and the owner-side
  // management of what it holds (list docs / delete one / clear the store).
  'microsite.set_store_writable',
  'microsite.store_docs', 'microsite.store_delete_doc', 'microsite.store_clear',
  // microsite.store_policy / set_store_policy / store_approve -- the page store's rules (how many
  // documents, whether a new one waits for review) and approving a waiting one (S2, 2026-10-02).
  'microsite.store_policy', 'microsite.set_store_policy', 'microsite.store_approve',
  // microsite.guide -- the frontend-authoring guide (design system, SDK
  // widgets, show-corpus-inline) the owner's agent reads before writing a page.
  'microsite.guide',
  // page / calendar / booking / appearance
  // The owner's homepage is now a microsite (the reserved `home` slug), so the
  // old built-in page content ops (get/put/pin/unpin/pinnable) are gone; what
  // remains is this instance's two outward addresses. Changing the handle and the
  // public URL are the same kind of thing (this instance's outward-facing
  // address), hence set_handle rather than update_handle.
  'page.set_public_url', 'page.set_handle',
  // The booker's three owner tools are all provided by the **sandbox**
  // (declared as OwnerTools, implemented on its own side): list and cancel
  // used to each have a separate implementation on the host, a different
  // way of writing the same thing the sandbox already had.
  'calendar.list_slots', 'calendar.cancel_booking', 'bookings.list',
  'set_owner_css', 'appearance.get_css',
  // appearance.set_favicon -- point /favicon.ico at an uploaded asset (asset_id
  // from assets.list); empty clears it back to the product default.
  'appearance.set_favicon',
  // suppliers
  'suppliers.list', 'suppliers.catalog', 'suppliers.status',
  'suppliers.create', 'suppliers.update', 'suppliers.delete',
  'suppliers.activate', 'suppliers.disconnect',
  'suppliers.validate_spec', 'suppliers.mail_test_send',
  // suppliers.agent_ops -- same as skill_update, added in the 2026-08-22
  // batch, golden didn't follow.
  'suppliers.agent_ops',
  // **The third source**: an owner op a supplier manifest declares for
  // itself (`owner_ops:`). Everything above is hardcoded on the host side;
  // this one lives in `backend/suppliers/google-calendar/manifest.yaml`,
  // added by F-C-16 -- and this golden didn't get updated at the time, so it
  // has been red ever since, unnoticed (see [[green-means-the-real-suite-ran]]:
  // a locally green run can't mask a cross-cutting guard's red).
  'suppliers.calendar_check', 'suppliers.calendar_list',
  // access requests / ip bans / domains / instance / marketplace / ai
  'access_requests.list', 'access_requests.update', 'access_requests.approve',
  'ip_bans.list', 'ip_bans.add', 'ip_bans.remove',
  'domains.list', 'domains.add', 'domains.remove',
  // A block's configurable settings go through a **generic** surface
  // (block_config.*), no longer a hardcoded set of tools per block:
  // booking.get_policy / set_policy came from exactly that, and had drifted
  // from the sandbox's own policy.
  'block_config.list', 'block_config.get', 'block_config.set',
  'instance.status', 'instance.inference_usage', 'instance.corpus_growth',
  // corpus_graph is a **newly-filled gap**: admin has always had
  // GET /stats/graph, and MCP had no twin; it didn't even have a line in the
  // hand-written comparison table -- the ratchet never saw it. Both facades
  // owed it after moving into the convergence point.
  'instance.corpus_graph',
  'instance.activity', 'instance.jobs',
  // Which model each feature runs on, and why (2026-10-16: "每个功能配的都是什么模型").
  'instance.models',
  // The owner's instance settings (internal hosts, skill catalogue), which moved out of the
  // deployment file. captcha.set is panel-only (it carries a raw secret), so it is not here.
  'instance.settings', 'instance.settings_set',
  // monitor -- visitor traffic. This branch's own tools: the raw event feed, the
  // summary (viewers / visits / views / events / bots are five different counts),
  // and the per-viewer session panel. They belong in this golden the day they ship.
  'monitor.events', 'monitor.stats', 'monitor.sessions',
  // The instance's own machinery (docs/design/event-bus-outbox-webhooks.md): the job queue and
  // periodic jobs, the event stream, and webhook endpoints — the Tasks and Webhooks panels' ops.
  'tasks.overview', 'tasks.list', 'tasks.get', 'tasks.periodic',
  'tasks.retry', 'tasks.cancel', 'tasks.run_periodic',
  'events.list', 'events.get', 'events.requeue',
  'webhooks.list', 'webhooks.create', 'webhooks.update', 'webhooks.delete',
  'webhooks.rotate_secret', 'webhooks.send_test', 'webhooks.deliveries', 'webhooks.redeliver',
  'webhooks.event_types',
  // Notification rules and linked IM chats (docs/design/notify-rules-and-live-transcript.md).
  'notify.rules', 'notify.event_types', 'notify.create_rule', 'notify.set_rule_enabled',
  'notify.delete_rule', 'notify.im_links', 'notify.link_im', 'notify.unlink_im',
  // monitoring.set -- the owner's traffic-collection master switch (off collects nothing). It is
  // an owner setting (returns the settings envelope), but its home is the monitor panel.
  'monitoring.set',
  // obsidian.import -- the owner MCP twin of the admin vault-upload route: sync the
  // vault's files (as JSON) into the corpus through the same SyncIngester. MCP-owned
  // (the admin surface is the bespoke multipart route, not a dispatched op).
  'obsidian.import',
  // instance.upgrade / upgrade_check -- the product-owned self-upgrade (a newer StandMeet
  // release is applied by the instance itself, not by touching the deploy host). Both are
  // owner tools; this golden was never updated when they landed (the recurring drift the
  // file header warns about).
  'instance.upgrade', 'instance.upgrade_check',
  // embeds -- the owner's embed snippets (the <script> drop-in / SDK bundle registry). Owner
  // CRUD; likewise added without updating this golden.
  'embeds.create', 'embeds.list', 'embeds.update', 'embeds.delete',
  'marketplace.search', 'marketplace.install',
  'account.set_full_name', 'account.set_timezone', 'byoai.set', 'ai_provider.presets',
  // api-key facade management (facade-directions.md; MCP-first)
  'api_keys.create', 'api_keys.list', 'api_keys.revoke', 'api_keys.update',
  'api_keys.list_denials', 'api_keys.add_denial', 'api_keys.remove_denial',
  'api.open', 'api.close', 'api.list_candidates',
  // jobs plugin (jobs / resume / applications)
  'jobs.register_source', 'jobs.list_sources', 'jobs.unregister_source',
  'jobs.fetch_new', 'jobs.fetch_result', 'jobs.show', 'jobs.discard',
  'resume.draft', 'resume.update_draft', 'resume.discard_draft',
  // résumé masters (docs/design/resume-masters.md)
  'resume.master_list', 'resume.master_get', 'resume.master_create', 'resume.master_update',
  'resume.master_delete', 'resume.draft_save_as_master',
  'resume.master_trash', 'resume.master_restore',
  'applications.commit',
  // job-loop roadmap (docs/design/job-loop-roadmap.md): the seen ledger and its assessment
  // (brief, homework, retention), outcomes and follow-ups, the workflow guides -- shipped across
  // v0.1.146–155 without this golden being updated.
  'jobs.record', 'jobs.annotate', 'jobs.history', 'jobs.mark_company', 'jobs.suggest_sources',
  // a practice interview's packet in and report back (docs/design/deepinterview-engine.md)
  'jobs.interview_packet', 'jobs.add_interview_report',
  'applications.update_outcome', 'applications.engagement', 'applications.export',
  'applications.gaps', 'applications.followups_due', 'applications.funnel',
  'applications.save_answers',
  // a committed application's tailored résumé, edited and downloaded (fed2a1e8a, 4d3b220b5)
  'applications.update_resume', 'applications.resume_pdf',
  'workflow.doctor', 'workflow.guide',
  // screen assistant -- the desktop cue app streams cards + heard lines to /admin/screen-assistant
  'assistant.push', 'assistant.read', 'assistant.prepare', 'assistant.context', 'assistant.cue',
  // the cue card reads the application's tailored résumé for the session's code (09fc5ec8a)
  'assistant.applications',
];

let token = '';
let sid = '';

test.describe('能力归一化 · 【对外】tools/list 工具面 golden(真实客户端发现路径)', () => {
  test.beforeAll(async ({ playwright }) => {
    resetInstance();
    const request = await playwright.request.newContext();
    await claim(request, findSetupToken(), {
      email: OWNER.email, password: OWNER.password,
      handle: OWNER.handle, fullName: OWNER.fullName,
    });
    const { csrf } = await loginAPI(request, OWNER.email, OWNER.password);
    token = await createAPIToken(request, csrf, 'norm-toolset');
    sid = await initMCP(request, token);
    await request.dispose();
  });

  test('tools/list 返回完整 owner 工具面(逐字等于 golden)', async ({ playwright }) => {
    const request = await playwright.request.newContext();
    const names = (await listTools(request, token, sid)).map((t) => t.name).sort();
    expect(names).toEqual([...GOLDEN_TOOLSET].sort());
    await request.dispose();
  });

  // A block can add its own field to the codes input schema (the
  // booker's max_bookings was the first, going through access.CodeExtras).
  // The access domain doesn't recognize it, so there's nothing at compile
  // time pinning down "it's still there": the wiring can break and stay
  // green, and the owner just loses the ability to set booking quotas via
  // MCP. This test pins exactly that down.
  test('codes 的入参 schema 带着能力贡献的字段(max_bookings)', async ({ playwright }) => {
    const request = await playwright.request.newContext();
    const tools = await listTools(request, token, sid);
    for (const name of ['codes.create', 'codes.update_quotas']) {
      const tool = tools.find((t) => t.name === name);
      expect(tool, `${name} missing from tools/list`).toBeTruthy();
      expect(
        Object.keys(tool?.inputSchema?.properties ?? {}),
        `${name} lost the block-contributed field`,
      ).toContain('max_bookings');
    }
    await request.dispose();
  });

  test('tools/list body 非空(回归守护:坏 schema 曾让整张表返空)',
    async ({ playwright }) => {
      const request = await playwright.request.newContext();
      const tools = await listTools(request, token, sid);
      expect(tools.length).toBeGreaterThan(0);
      // Every tool must have a name -- proving serialization wasn't truncated
      // by some bad schema.
      for (const t of tools) expect(t.name).toBeTruthy();
      await request.dispose();
    });
});
