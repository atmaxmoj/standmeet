# Writing guides and writing rules

Status: sections 1 to 12 are built and released in v0.1.220 (2026-12-24). Section 13 is built after that release. Design calls in this file are the designer's unless a line quotes the owner.

The owner's request (2026-12-24): the instance needs a place for agent files such as writing style and writing format, and the instance should run gates on writing format that the owner defines. The readers of these files are agents.

## 1. The problem

The owner's rules for how to write exist today in three places that only one client can read:

- Claude Code skills on his laptop (a style skill).
- Notes in one client's memory (the bilingual pane format, "the title is English only", "add diagrams").
- A checklist in a private repository for one scheduled agent.

Since v0.1.218 a hosted app (Claude, ChatGPT, Gemini) connects to `/mcp` with OAuth. A hosted app has no filesystem and none of these files. On 2026-12-24 a hosted Claude wrote a raw note with `[[slug]]` links. Links resolve by title, so they did not resolve. Nothing told that client the rule, and nothing checked the text.

Two needs follow:

1. **Text an agent reads before it writes.** It must come from the instance, so each client gets the same text.
2. **Checks the instance runs on each write.** A client that did not read the text still cannot store a text that breaks a rule.

## 2. What the instance has now

| Mechanism | What it is | What it lacks for this need |
|---|---|---|
| `skills.*` (`agent_skills`, `agent_skill_versions`) | Named, versioned text that an agent pulls and follows. Owner-writable through MCP. Each edit is a new version. | The server instructions do not name it. An agent has no reason to call it before a write. It has no admin page. |
| `workflow.guide`, `microsite.guide` | Text shipped in the binary. The server instructions name both. | The owner cannot edit them. |
| `guardI18n` + `corpus.check_i18n` | A fixed check on the multilingual pane structure. `corpus.create` and `corpus.update` reject a broken structure. The check tool returns the same diagnostics without a write. Vault import accepts the text as it is. | The check is code. The owner cannot add a rule. `writing_create` does not run it. |
| Résumé draft `check` | Findings on a draft; `applications.commit` refuses until each finding is accepted. | Résumés only. |

The first row is the store this request asks for. The third row is the gate pattern this request asks for, with one rule in it.

## 3. Decisions

### 3.1 Guide text is a skill. The skills subsystem does not change.

A writing guide is a skill that the owner writes (`skills.create`), for example `writing-style` and `writing-format`.

The skills package has an owner ruling: it is independent, it has no bridge to another subsystem, and a skill carries no privilege. This design keeps that ruling. It adds no field to a skill and no link from a skill to the corpus.

An agent finds a guide by its description. The server instructions get one general sentence (section 5.1). The agent calls `skills.list`, reads the descriptions, and reads each skill that covers its work. This is how Claude skills and the CircleCI MCP server (`list_skills`) select text: a short description is always in context, and the body costs context only when the agent needs it.

Consequence for the owner: the description of a guide must say when to read it. "Read before you write or edit a wiki entry, an output or a writing" is a good description. "My style" is not.

### 3.2 Rules are a separate object in the corpus domain.

A rule is data that the instance checks. It is not part of a skill, for two reasons:

- The skills ruling forbids a bridge from a skill into another subsystem.
- A skill edit has danger class `write`. A hosted app holds `write`. If rules were inside a skill, text on a web page could tell a hosted app to remove a rule. A rule change must need more authority than a text write (section 6).

### 3.3 A rule is deterministic. No model judges a text.

The same text and the same rules give the same findings on each run. The instance holds state and runs fixed checks; the client's model does the reasoning.

A model as judge is left out of this version. A judge gives different verdicts on the same text, and a judge that is the same model as the writer makes the same errors as the writer. Style that needs judgement stays in the guide text. The mechanical part of style (a phrase list, a sentence length) becomes a rule.

### 3.4 One function checks. The dry run and the write call it.

`rules.check` and each write entry call the same function with the same rules. A text that passes the dry run passes the write. This is the existing rule of `corpus.check_i18n`.

### 3.5 Quoted text and code are exempt. There is no waiver list.

An essay about bad phrases must be able to quote one. A `forbid` or `require` rule does not read code fences, inline code, URLs or block quotes. So a write never needs an "accept this finding" argument, and an agent cannot waive a rule for itself.

The pane syntax of a multilingual note uses `> >` prefixes. The parser removes that prefix first, so pane text is normal text and a quote inside a pane is a quote.

### 3.6 Raw notes are not checked unless a rule names them.

The corpus model says "capture raw freely". A rule lists the surfaces it applies to. The seeded examples and the documentation do not list `raw`.

### 3.7 Vault import never rejects.

The vault is a mirror. A rejected file is content the owner loses. Import stores the text and reports the findings in its import report, as it does for the pane structure today.

### 3.8 Three strengths

The owner's correction (2026-12-24): "规则应该有软硬之分".

| Strength | Where it lives | Who applies it | What happens when a text breaks it |
|---|---|---|---|
| Guidance | The text of a skill | The writing agent, by its own judgement | Nothing. The instance does not read the text for it. |
| Soft rule | `write_rules`, `level: soft` | The instance, on each write | The write is stored. The receipt names the finding. `rules.log` records it. `rules.audit` lists the entry until the text is corrected. |
| Hard rule | `write_rules`, `level: hard` | The instance, on each write | Nothing is stored. The operation returns an error that names each finding. `rules.log` records it. |

Use a hard rule only for a rule with no exception that a quote cannot cover, because a hard rule has no waiver. Use a soft rule for a rule that is right most of the time. The owner changes the strength with one `rules.set`.

## 4. The rule

### 4.1 Fields

| Field | Type | Meaning |
|---|---|---|
| `id` | slug, unique for the owner | The name a finding cites. |
| `kind` | `forbid`, `require`, `limit`, `builtin` | Section 4.2. |
| `surfaces` | list of `wiki`, `output`, `writing`, `subjectivity`, `raw` | Where the rule applies. Not empty. |
| `scope` | `title`, `body`, `excerpt` | Which part of the entry the rule reads. Default `body`. |
| `lang` | language code, optional | With a value: the rule reads only the panes of that language. On a note with no panes it reads the whole body. |
| `level` | `hard`, `soft` | A `hard` rule rejects the write. A `soft` rule lets the write through and puts its finding in the receipt. Section 3.8. |
| `message` | text, 300 characters at most | What the writer must do. One instruction. It is shown to an agent. |
| `spec` | JSON | The parameters of the kind. |
| `enabled` | boolean | A disabled rule is kept and not run. |

Table `write_rules`, one row for each rule, with `owner_id`. The table keeps the current state only; a rule change is not versioned.

### 4.2 Kinds

**`forbid`** — the text must not contain a phrase or a pattern.
`spec`: `{"phrases": ["综上所述", "值得注意的是"]}` or `{"pattern": "<RE2>"}`, optional `"case_sensitive": true`.
One finding for each occurrence, 20 at most for a rule.

**`require`** — the text must contain a phrase or a pattern at least `min` times.
`spec`: `{"pattern": "<RE2>", "min": 1}`.

**`limit`** — a count must be inside a range.
`spec`: `{"unit": "<unit>", "per": "document" | "paragraph" | "sentence", "min": n, "max": n}`. One of `min` and `max` is required.

**`builtin`** — a check that the code supplies and the owner switches on.
`spec`: `{"check": "<name>"}`.
- `links_resolve`: each `[[X]]` resolves to the title of an entry of the owner. The finding names each link that does not.
- `heading_order`: a heading is at most one level deeper than the heading before it.
- `footnotes_paired`: each `[^n]` mark has a `[^n]:` note, and each note has a mark.
- `citations`, with `"style"`: the mechanism a text cites by. The owner asked for the citation styles as hard checks (2026-12-24).

| `style` | A source is | A finding is |
|---|---|---|
| `chicago-notes` | a footnote | each parenthetical citation, `(Doe, 2019)` or `(Doe 12)`; each mark with no note; each note with no mark |
| `apa` | `(Author, Year)` | `(Author Year)` with no comma; `(Author page)`; a text that cites and has no `References` heading |
| `mla` | `(Author page)` | each `(Author, Year)`; a text that cites and has no `Works Cited` heading |

A style check reads the mechanism, which a pattern can decide. It does not read the order of the parts inside one reference (author, title, place, year): no pattern tells a title from a publisher. That part stays guidance in the skill. A footnote's own text is not read for parentheticals, so `(Oxford, 2019)` inside a note is a place and a year.

The pane structure check (`i18n`) stays where it is. It is not an owner rule: a broken structure hides half of a note from the reader. `rules.check` returns its diagnostics with the rule findings, so one dry run covers both.

### 4.3 How each unit is counted

A numeric rule states how it counts. One definition for each unit, used in each place.

| Unit | Count |
|---|---|
| `chars` | Unicode code points. White space is not counted. Punctuation is counted. |
| `han` | Code points of the Unicode script Han. Punctuation, Latin letters and digits are not counted. |
| `words` | Runs of non-space characters that contain a letter or a digit. Han text is not counted in words. |
| `lines` | Lines that are not empty. |
| `headings`, `images`, `links`, `code_blocks` | Markdown elements of that type. |
| `diagrams` | Code fences whose language is `mermaid`. |

`per`:
- `document`: the scope as a whole.
- `paragraph`: a block between blank lines. Headings, tables and code fences are not paragraphs.
- `sentence`: text that ends at `。`, `！`, `？`, `!`, `?`, or at `.` before white space or the end of the paragraph.

Before a `forbid`, `require` or `limit` rule reads the text, the checker replaces code fences, inline code, URLs and block quotes with spaces. Line numbers stay the same.

### 4.4 Limits on a rule set

- 200 rules for an owner. 500 phrases in a rule. 500 characters in a pattern.
- Patterns are Go RE2. RE2 runs in time linear in the text, so a pattern from the owner cannot stall a write.
- `rules.set` compiles the pattern. An invalid pattern is rejected with the compiler's message.

## 5. What an agent sees

All text in this section is for an agent. It follows ASD-STE100: one instruction in a sentence, one word for one meaning, active voice.

### 5.1 Server instructions (two added lines)

```
- Before you write or edit a wiki entry, an output or a writing, call skills.list. Read each
  skill whose description covers the work (skills.get).
- The instance checks each write against the owner's rules. A rejected write lists each finding
  and how to fix it. To check a text and write nothing, call rules.check.
```

The text is fixed for the version. It does not change with the owner's data.

### 5.2 Operations

| Operation | Kind | Danger | Input | Output |
|---|---|---|---|---|
| `rules.list` | read | `read` | `surface` (optional) | Each rule: id, kind, surfaces, scope, lang, level, message, spec, enabled. |
| `rules.check` | read | `read` | `surface`, `title`, `body`, `excerpt` | `acceptable`, `findings`, the pane diagnostics. Writes nothing. |
| `rules.set` | action | `authority` | A full rule. Creates the rule, or replaces the rule with that id. | The stored rule. |
| `rules.delete` | action | `authority` | `id` | — |
| `rules.audit` | read | `read` | `surface`, paging | Stored entries that break the current rules, with their findings. |

| `rules.log` | read | `read` | `rule` (optional), paging | The findings at write entries, newest first. Section 6. |

`rules.audit` answers "which entries break a rule I added today". A new rule does not reject an entry that is already stored. The audit computes the findings from the stored text on each call; no finding is stored.

### 5.3 A finding

```json
{"rule": "no-summary-closers", "level": "hard", "scope": "body", "line": 14,
 "found": "综上所述", "message": "Delete the closing summary sentence."}
```

For a `limit` rule the finding adds `"measured": 74, "max": 60, "unit": "han", "per": "sentence"`.

`found` is the matched text, 80 characters at most. `line` is a line of the text that the client sent.

### 5.4 A rejected write

The checker runs each rule and returns each finding in one response. One corrected write is then enough.

```
nothing was written. this text breaks 2 hard rules of the owner for "writing":
  · title, rule title-english-only: found "常识" — Write the title in English. Put the Chinese
    title in the zh pane as a level-1 heading.
  · line 14, rule no-summary-closers: found "综上所述" — Delete the closing summary sentence.
soft rules (these do not block a write; correct them in the same edit):
  · line 31, rule sentence-length: 74 han in one sentence, max 60 — Split the sentence.
correct the text and send the write again. rules.check runs the same check and writes nothing.
```

Error code `rule_violation`. The admin API returns the same findings as JSON.

### 5.5 An accepted write

The receipt adds `"rules": {"checked": 7, "soft": [ ...findings ]}`. `checked` is the number of rules that applied to this surface. `soft` holds the finding of each soft rule that the stored text breaks. An agent that sees `checked: 0` knows that no rule read its text.

## 6. Where the check runs

| Entry | A finding of a `hard` rule | A finding of a `soft` rule |
|---|---|---|
| `corpus.create`, `corpus.update`, `corpus.promote` | The write is rejected. | In the receipt. |
| `writing_create` (create and update) | The write is rejected. | In the receipt. |
| `subjectivity_write` | The write is rejected. | In the receipt. |
| Admin panel edits | They call the same operations, so the same result. The panel shows the findings next to the editor, with the rule id. | Shown next to the editor. |
| `obsidian.import` | The text is stored. The finding is in the import report. | In the import report. |
| `writings.publish` | Not checked again. The text did not change after `writing_create`. | — |

`corpus.promote` checks the text against the rules of the target surface.

`writing_create` also starts to run the pane structure check. It does not run it today; that is a gap in the present code.

### A hard rule, step by step

The rule, stored by `rules.set`:

```json
{"id": "title-english-only", "kind": "forbid", "surfaces": ["writing", "wiki"],
 "scope": "title", "level": "hard", "spec": {"pattern": "\\p{Han}+"},
 "message": "Write the title in English. Put the Chinese title in the zh pane as a level-1 heading."}
```

A client calls `corpus.create` with `genre: "wiki"`, `title: "常识的两种用法"` and a body.

1. `createCorpus` (`backend/internal/corpus/ops/corpus_write.go`) decodes the arguments.
2. It runs the pane structure check (`guardI18n`), as it does today.
3. New: it calls `guardRules(ctx, deps, ownerID, surface, title, body, excerpt)`.
   - The repository reads the owner's enabled rules whose `surfaces` hold `wiki`.
   - `textrules.Check(rules, document)` returns the findings. For this rule: the pattern matches `常识的两种用法` in the title.
   - `guardRules` writes one row to the rule log for each finding.
   - One finding has `level: hard`. `guardRules` returns an error with code `rule_violation` and the text of section 5.4.
4. `createCorpus` returns that error. It does not reach `createByGenre`. No row is written to the corpus, the search index or the link table.
5. The client's model reads the error, changes the title, and calls `corpus.create` again. Step 3 finds nothing hard. The entry is stored.

The check is before the database write and inside the operation. Each face that reaches the operation (MCP with a signed key, MCP with a connector token, the admin panel) gets the same result. A client cannot skip the check, because it has no other way to write the entry.

### What the owner sees

A gate that the owner cannot watch can stop working, or block good work, and he does not learn of it. So each finding is recorded.

`rules.log` (read, paged, newest first). One row for each finding at a write entry:

| Field | Meaning |
|---|---|
| `at` | When. |
| `rule`, `level` | Which rule. |
| `operation`, `surface` | For example `corpus.create`, `wiki`. |
| `client` | The key name or the connected app that sent the write. |
| `outcome` | `rejected`, or `stored` (a soft finding, or an import). |
| `found`, `line` | The matched text and its line. |
| `entry` | The id of the entry, when one was stored. |

The rows are in their own table, `write_rule_log`. Each write of a row deletes the owner's rows older than 90 days. (The first draft of this design put the rows in the instance's event log; that log has consumers and delivery state, and a row here has neither.)

The rules page of the admin panel shows, for each rule: its strength, the count of rejected writes and stored findings in the last 30 days, and the last five rows. A hard rule with many rejections from one client shows a rule that agents cannot meet, or a guide that they do not read. A rule with no row shows a rule that reads nothing.

### Authority

| Who | `rules.list`, `rules.check`, `rules.audit` | `rules.set`, `rules.delete` |
|---|---|---|
| A hosted app through the connector (scopes `read`, `write`) | yes | no |
| A signed key with the `authority` scope | yes | yes |
| The owner in the admin panel | yes | yes |

A hosted app reads web pages and files. Text in them can instruct the model. Such a client can write a note, and the rules check that note. It cannot change the rules.

A hosted app with `write` can still edit a guide's text with `skills.update`. That is the present behaviour of skills. Each version is kept, so the owner can read and restore the earlier text.

## 7. Code

Status: built, 2026-12-24.

- `backend/internal/infra/textrules` — the checker. A pure function: `(rules, document) → findings`. It imports no domain. `rule.go` (the rule, its validation), `view.go` (panes, masking), `count.go` (units, paragraphs, sentences), `check.go` (the kinds), `citations.go` (footnotes and citation styles).
- `backend/internal/corpus/repo/write_rules.go` — the two tables. `WriteRulesOf(noteRefs)` reaches the store from the note-ref repo: the corpus `Deps` struct is at the size the linter lets a function take by value, and a ninth field would make 127 functions take it by pointer.
- `backend/internal/corpus/usecase/write_rules.go`, `write_rules_text.go` — the gate (`GuardWrite`, `CheckText`, `RuleChecker`), and the text of a refused write.
- `backend/internal/corpus/ops/rules.go`, `rules_audit.go`, `rules_gate.go`, `obsidian_rules.go` — the operations, the gate at each entry, the import report.
- `backend/internal/routes/admin/corpus.go` — `/api/admin/rules`, `/rules/check`, `/rules/log`, `/rules/audit`, `/rules/{id}`.
- `backend/internal/infra/facadeparity/client.go` — the caller's name in the context (a key's label, a connected app's name), for the log.
- `backend/internal/owner/skills/bundled_format.go` — the bundled skill `writing-format`. A test at the composition root (`cmd/server/port/writing_format_test.go`) fails when its pane example differs from the corpus's.
- `backend/internal/routes/mcphandle/server.go` — the two lines of section 5.1.
- `backend/db/migrations/2026-12-24-write-rules.sql`, with `e2e/test/upgrade-write-rules.spec.ts`.
- `app/src/components/admin/sections/WritingRulesSection.tsx` and `sections/rules/` — the rules page; `sections/corpus/RuleRefusal.tsx` — the refusal next to the corpus editor.

## 8. What ships as content

- A bundled skill `writing-format`. It states how this instance stores and renders text: the multilingual pane structure (from `i18n.MinimalExample`), links resolve by title, the title is plain text. This is behaviour of the product, so each instance gets it, and a release updates it.
- No bundled rule. Rules are the owner's.
- After the release, the owner's present rules move onto his instance as his first skill and rules. Examples: skill `writing-style`; rule `title-english-only` (`forbid`, scope `title`, pattern `\p{Han}`, surface `writing`); rule `zh-filler-phrases` (`forbid`, lang `zh`, a phrase list); rule `links-resolve` (`builtin`).

## 9. Tests

End to end, black box, each one red on the code before the change. Each schema change has an upgrade test.

Guide text:
1. The server instructions name `skills.list` for a write.
2. A fresh instance lists the bundled skill `writing-format`; its body holds the minimal pane example.
3. An owner skill written through MCP is listed with its description; `skills.get` returns the body.

Rules, storage and authority:
4. `rules.set` stores a rule; `rules.list` returns it; a second `rules.set` with the same id replaces it.
5. `rules.set` with an invalid pattern is rejected, and the error holds the compiler's message.
6. A connector token with `read write` reads the rules and cannot set or delete one.
7. The upgrade from the release before adds `write_rules`, and the instance starts.

The gate:
8. A `hard` `forbid` rule rejects `corpus.create` for a wiki entry; the error names the rule, the line, the found text and the message.
9. The same text with the phrase inside a block quote is accepted. The same for a code fence.
10. Two broken rules give two findings in one rejection.
11. A `soft` rule does not block; the entry is stored and the receipt holds the finding.
12. A rule for `wiki` does not read a raw note.
13. `rules.check` on a text returns the findings that the write returns, and stores nothing.
14. A `limit` rule with `unit: han, per: sentence, max: 60` rejects a 74-Han sentence and accepts one with 60 Han and 30 punctuation marks.
15. A rule with `lang: zh` reads the zh pane and does not read the en pane.
16. `links_resolve` names the link that does not resolve and accepts the link that does.
17. `corpus.promote` from raw to wiki checks the wiki rules.
18. `writing_create` rejects on a `hard` rule and rejects a broken pane structure.
18a. After a rejected write, `corpus.list` does not hold the entry, and `rules.log` holds one row with the rule id, the operation and the client.
18b. After an accepted write that breaks a soft rule, `rules.log` holds one row with outcome `stored`.
19. `obsidian.import` stores a file that breaks a rule; the import report holds the finding.
20. A disabled rule is not run.
21. `rules.audit` lists an entry that was stored before the rule existed.

Admin panel:
22. The rules page lists the rules; the owner adds one, and a wiki save that breaks it shows the finding next to the editor.
23. The "try a text" box shows the findings of `rules.check`.

Checker unit tests (pure function): each unit of section 4.3 on a fixed text, with the expected count.

## 10. Phases

1. **Guide text.** The two instruction lines, the bundled skill. Tests 1–3. No schema change.
2. **Rules.** The table, the checker, `rules.list` / `check` / `set` / `delete`, the gate at each entry of section 6. Tests 4–20.
3. **Audit and panel.** `rules.audit`, the rules page, the findings next to the editor, a page that lists and edits the `skills.*` text. Tests 21–23.

Each phase is releasable alone.

## 11. Not in this design, and how the need is met

- **A new store of agent files with paths (an `AGENTS.md` tree).** The need is a place for agent text with versions. `skills.*` is that place.
- **Guide text as a corpus entry.** The visitor agent answers from the corpus. Instructions for a writing agent would enter retrieval. Skills are outside the corpus.
- **A field on a skill that binds it to an operation, and instructions that list the owner's skills.** This is a bridge from skills into the framework, which the skills ruling forbids. Selection by description meets the need.
- **Rules inside a skill.** See 3.2.
- **A model as judge.** See 3.3. When the owner has a measured error rate for a judge, a `judge` kind can be added; the rule fields already carry `level` and `message`.
- **A waiver list on a write.** See 3.5.
- **A linter on the client (Vale, markdownlint).** A hosted app has no filesystem. The rule kinds follow Vale's model (a rule is data with a kind, a level, a scope and a message); check the kinds against Vale's documentation before the build.
- **Résumé and microsite surfaces.** The résumé check and the microsite never-list are the same kind of rule. They keep their present code in this design. The checker is in `infra` so that they can move to it later.

## 12. Known ceilings

- Selection of a guide depends on its description. An agent that skips `skills.list` writes without the guide; the rules then catch only what a rule can state.
- A `limit` rule with `lang` and `min` on a note with no panes counts the whole body.
- A sentence ends at the marks of section 4.3. An abbreviation with a period ("e.g. x") ends a sentence early.
- A rule added today does not change stored entries. `rules.audit` shows them.
- `rules.audit` reads one page of entries in one call, so a page may list fewer entries than its size and still have a `next_cursor`. It reads wiki, output, subjectivity and raw. A writing is checked when it is saved and is not audited.
- A vault import through MCP reports the findings from the files as they were sent (top folder = genre, file name = title, frontmatter dropped). The panel's multipart vault upload does not report.
- The panel has no page for the `skills.*` text yet. Those operations reach MCP only; a page needs them on the admin face.
- The citation check matches `(Capitalised-word Year)`. A sentence such as "(Founded 2019)" is a finding under `chicago-notes` and `mla`.
- The guide text and the rules can state the same thing twice and then disagree. Convention: a guide does not restate a rule; it says "the instance checks the mechanical rules; read them with `rules.list`".

## 13. A long text in parts

### 13.1 The problem

A hosted model cannot put a long text in one tool call. The limit is the model's, about 64 KB for one argument. The owner, 2026-12-24: "其实是各大模型的自己啥想限制有64kb". The instance stores a long text without trouble. The client cannot send one.

A second cost is the answer. `writing_create` answers with the whole text.

The owner pasted a proposal from a hosted Claude that had hit the limit. This section is that proposal, checked against the code, with the changes in 13.6.

### 13.2 Operations

Six operations, on the MCP face only. The panel's editor holds the whole text and does not need them.

| Operation | Kind | What it does |
|---|---|---|
| `corpus.outline` | read | Version, size, and for each language the section headings with sizes. No text. |
| `corpus.get_section` | read | The text of one section, without pane prefixes. |
| `corpus.patch` | write | Applies operations to the stored text. |
| `writings.outline`, `writings.get_section`, `writings.patch` | | The same three for a writing. |

`corpus.*` takes `genre` + `id` (raw, wiki, output, subjectivity). `writings.*` takes `writing_id`. One flow serves both (`ops/text_patch.go`).

### 13.3 A patch

```
corpus.patch { genre, id, base_version, ops: [...], dry_run? }
  → { version, changed: [{op, lang, heading}], bytes, rules }
```

| `op` | Fields | Rule |
|---|---|---|
| `replace_text` | `lang`, `old`, `new` | `old` is in that language's text one time. |
| `replace_section` | `lang`, `heading`, `body` | `body` is the whole new section, heading line first. |
| `insert_section` | `lang`, `after`, `body` | Goes after the section `after`. No `after` = the end of that language's text. |
| `delete_section` | `lang`, `heading` | |

- `lang` names a pane. The client sends text without the `> > ` prefix. The instance finds the text in that pane and writes the prefix. A text with panes refuses an operation with no `lang`: text outside the panes shows under every language.
- A section runs from its heading to the next heading of the same or a higher level, inside its pane. A `## ` line inside a code fence is not a heading.
- `occurrence` picks one section when a heading is there more than once.
- All operations of one call apply, or none does. Each operation sees the text the operation before it left.
- A match count that is not one is refused. The refusal states the count.
- A patch is the same write as an update. It passes the pane check and the owner's rules. It keeps every field it does not name (tags, parent, cover, published state).
- The answer never holds the text.

### 13.4 The version

The version is a short hash, as the owner asked ("writing的版本可以用一个短哈希吧，像是git的一样"): the first 12 hex characters of SHA-256 over title, excerpt and body. The instance computes it on read and does not store it. No migration.

`corpus.get`, `writings.list`, `writing_create`, `outline`, `get_section` and each patch receipt carry `version`. A patch must carry the version the client read as `base_version`. If the text changed since, the patch is refused with code `stale_version` and the current version. An edit the owner made in the panel is therefore not overwritten by a client that holds an older text.

### 13.5 A long new text

Create the entry with its first part. Add each section with `insert_section`. No upload-in-chunks operation exists: it would send the whole text again and only move the limit.

### 13.6 Changes to the proposal

- The proposal named `writings.*` only. A long wiki entry or output has the same limit, so `corpus.*` has the same three operations.
- Chunked upload: not built (13.5).
- "Draft and publish apart": not built. A writing has one body and a `published` switch. A second body is a schema change and changes the panel's editor. It is a separate design.
- "Warn when the two panes have different section counts": not a patch feature. It belongs in the rules as a builtin check, so the owner chooses soft or hard. Not built.

### 13.7 Code and tests

- `backend/internal/corpus/i18n/lines.go` — each line of a body with its place in the pane structure, by the grammar of `Parse`.
- `backend/internal/corpus/usecase/text_patch.go`, `text_patch_ops.go` — version, outline, section, and the operations, in memory.
- `backend/internal/corpus/ops/text_patch.go`, `corpus_patch.go`, `writings_patch.go` — the flow and the two targets.
- `e2e/test/text-patch.spec.ts` — 11 tests. They failed on the code before this section (no `version` field).

### 13.8 Known ceilings

- The schema names four genres. A post is short and is not tested as a patch target.
- `replace_text` matches inside one pane's run of text. It does not match across two `[!i18n]` blocks.
- A dry run that breaks a hard rule writes a `rejected` line to the rules log, as `rules.check` does not.
