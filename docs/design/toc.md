# Table of contents: one declared mechanism for microsites and Markdown

Status: built 2026-12-25, not accepted yet. The code is in `sdk/packages/react/src/toc/`. The spec
of T1 is `e2e/test/toc-declared.spec.ts`. The owner asked for this mechanism. The session that wrote
this spec does the acceptance. It does not write product code.

The first build (v0.1.232) put the TOC in the flow of the page, and it scrolled away. The owner
rejected that on 2026-12-25: "这位置不行，它需要是一个fix住的，不然很难用". This document describes the
second build: one line that stays on screen, the same at every width.

## 1. Goal

An author declares a table of contents once. The system collects the sections that follow.
The system makes the links. The author keeps no second list.

The model is LaTeX: `\tableofcontents` plus `\section`. Owner, 2026-12-25: "我只需要在头上声明然后后面通过chapter和section的标记，它可以自动收录，自动链接点击anchor".

A page without the declaration gets no table of contents and no visible change.

## 2. Terms

- **TOC**: the rendered table of contents.
- **Entry**: one line of the TOC. It links to one section heading.
- **Declaration**: the author's mark that asks for a TOC.
- **Line**: the closed TOC. It shows a label and the number of entries.
- **Reading band**: the part of a phone viewport that no fixed or sticky element covers.

## 3. Authoring contract

### 3.1 Microsite (React, `@standmeet/sdk`)

```tsx
<Doc>
  <Toc />
  <Section title="A check that says clean and cannot see" short="Story">…</Section>
  <Section title="From one server to no single point of failure" short="Availability">
    <Sub title="Stage 0">…</Sub>
  </Section>
</Doc>
```

- `<Toc />` is the declaration. The line appears where the author puts it, and stays on screen from
  there on. It stays only as far as its parent goes, so `<Toc />` stands directly in `<Doc>`.
- `<Section>` renders its own `h2`. `<Sub>` renders its own `h3`.
- `short` is optional. The TOC shows `short` when it is given. The heading always shows `title`.
- The component makes the heading id from `title`.

### 3.2 Markdown (writings and wiki notes)

- A line that holds only `[toc]` is the declaration.
- The TOC lists each `##` and `###` heading that follows in the same language block.
- A bilingual note (`[!i18n]` with `[!lang]` blocks) declares `[toc]` inside each language block.
  Each TOC lists the headings of its own language block only.

### 3.3 Levels

The TOC has two levels: `h2` and `h3`. No option changes this in the first version.

## 4. Behaviour

1. Each entry is a link to a heading id in the same document.
2. A click on an entry scrolls to the heading. The page does not reload.
3. The line stays at the top of the area that scrolls. A heading has no link back to the TOC,
   because the TOC is always there.
4. The TOC is in the first HTML that the server sends. Without JavaScript the line stays, opens and
   closes, and the links work. JavaScript only closes the open list (section 5, decision 4).
5. Heading ids are unique in the document. A repeated title gets a numbered suffix.
   In a bilingual note, the ids of the two languages do not collide.
6. A heading in Chinese, Japanese or Korean gets a working id.

## 5. Layout (the phone is the owner's main concern)

Owner, 2026-12-25: "mobile的布局我最关心，现在其实已经很挤了".

Measured baselines, viewport 390 x 760, 2026-12-25:

| Page | Fact | Value |
|---|---|---|
| Cover microsite `wevend-ai-native-software-developer` | page height | 10,585 px |
| same | top of the ask input | 337 px |
| same | number of `h2` | 8 |
| Writing `how-i-write-code-with-ai` | top of the `h1` | 442 px |
| same | top of the first paragraph | 506 px |
| same | fixed ask bar at the bottom (`reader-chat`) | top 629 px, height 129 px |
| same | reading band | about 600 px |
| same | number of `h2` | 8 |
| same | headings that have an id | 0 |

Design decisions (1 is the owner's; the owner can overrule the others):

1. **The line stays on screen.** It stands where the author declared it. When the reader scrolls
   past that place, it stops at the top of the area that scrolls. It costs the reading band 44 px.
   In the reader it stops below the site's own bar.
2. **One form at every width.** A phone and a wide screen show the same line.
3. **The open list lies over the text.** It does not move the text the reader is at. It takes at
   most 60% of the height of the window. A longer list scrolls inside itself.
4. **A choice, a tap beside the list, or Escape closes it.** Escape puts the focus on the line.
5. **CSS does the layout.** A script that decides layout moves the page after load. See the project
   memory `reader-chat-layout-is-css-ssr-not-js`.
6. A long entry wraps. It is not cut.
7. **The line is a solid bar**: the color of the text behind, the color of the page for the label.
   In the page's own color it looked like a rule. Owner, 2026-12-25: "太不明显".

## 6. Mechanism constraints

1. One function makes a heading id from a title. The microsite components and the Markdown
   renderers call the same function. (One fact, one source.)
2. One set of CSS classes styles the TOC on both surfaces. The classes are semantic and live
   in the SDK stylesheet. No style is written in TSX.
3. Microsite: the TOC must be in the prerendered HTML. The build renders once to collect the
   sections and once to write the TOC (the LaTeX two-pass). The build entry is
   `builder/template/src/entry-server.tsx`. The browser must hydrate to the same HTML.
4. Markdown: the renderers are `app/src/components/writings/WritingArticleMarkdown.tsx`,
   `app/src/components/visitor/WikiReaderClient.tsx`, and the SDK's `CorpusWidget`
   (`sdk/packages/react/src/widgets/CorpusWidget.tsx`). Each one must handle `[toc]`.
5. The existing `data-testid="wiki-toc"` in `ReaderLayout.tsx` is the note tree, not a heading
   TOC. Do not reuse that name.
6. No new dependency for a job that 30 lines do.
7. The owner's rules in `CLAUDE.md` apply: test first, end-to-end, Makefile targets only.

## 7. Out of scope

- A highlight of the current section.
- Automatic section numbers.
- A TOC for a page that did not declare one.
- Levels below `h3`.

## 8. Acceptance criteria

Each criterion states how to measure it and what fails it. The viewport for the M criteria is
390 x 760. Measure in an `<iframe>` of that size, or in a device emulation of that size.

### General

| Id | Criterion | Fails when |
|---|---|---|
| G1 | Fetch the page with `curl` (no JavaScript). The HTML holds one TOC with one link for each collected heading, in document order. | A link is missing, or the TOC is empty in the static HTML. |
| G2 | Add one `<Section>` (or one `##` heading) and build again. The TOC has one more entry. The source holds no second list of titles. | The author must edit two places. |
| G3 | Two sections have the same title. | Two headings share an id, or an entry links to the wrong heading. |
| G4 | A heading in Chinese. Click its entry. | The heading does not come into view. |
| G5 | A bilingual note with `[toc]` in each language block. | A TOC lists a heading of the other language, or an id repeats in the document. |
| G6 | A page with no declaration, before and after the release. | A TOC element is in the DOM, or the page height changed. |
| G7 | Search each surface for the literal text `[toc]`: the reader, the inline corpus widget, a chat answer that cites the note, the excerpt, the meta description. | The literal text is visible to a visitor. |
| G8 | Click an entry and record the network. | A document request is sent (the page reloaded). |
| G9 | The TOC is a `nav` with a label. The entries are a list. A keyboard can reach and follow each entry. | Any of the three is false. |
| G10 | `grep` for the id function. | A second implementation exists. |
| G11 | An existing live microsite that does not use the new components, before and after the upgrade. | Its page height or its first screen changed. |

### Phone (390 x 760)

| Id | Criterion | Fails when |
|---|---|---|
| M1 | Height of the closed TOC. | More than 48 px. |
| M2 | Height of the tap area of the closed line, and of each entry when open. | Less than 44 px. |
| M3 | `document.documentElement.scrollWidth` with the TOC closed and with it open. | More than 390. |
| M4 | Cover microsite with `<Toc />` after the intro paragraph: top of the ask input. | Not 337 px (tolerance 2 px). |
| M5 | Writing with `[toc]` as the first line of the body: top of the first paragraph. | More than 506 + 48 px. |
| M6 | Scroll to the last heading. Read the place of the line and the reading band of a writing. | The line is not whole on screen, it covers the site's bar, or the band is less than 550 px. |
| M7 | Tap an entry. Read the top of the target heading in the viewport. | It is above the bottom edge of the line, below 160 px, or under a fixed element. |
| M8 | Height of a collected heading, with and without the declaration. | The height changed. |
| M9 | Open the TOC in the middle of a page with 8 entries. Close it by a choice, by a tap beside it, and by Escape. | The text moved, the list goes under the ask bar, an entry is cut, or one of the three does not close it. |
| M10 | Layout shift after load (`PerformanceObserver`, type `layout-shift`). | A shift comes from the TOC. |

### Wide (1280 x 800)

| Id | Criterion | Fails when |
|---|---|---|
| D1 | Scroll to the last heading. | The line is not whole on screen. |
| D2 | A writing or a wiki note with the left note tree visible. | The TOC overlaps the tree or the text. |

### Tests and gates

| Id | Criterion | Fails when |
|---|---|---|
| T1 | An end-to-end spec drives G1, G2, G8, M1, M3 and M7 through the browser. | The spec asserts on internals instead of on what a visitor sees. |
| T2 | The spec is red on the code before the change. The red run is kept. | No red run exists. |
| T3 | `make app-lint` and the existing suites that touch microsites and the reader. | Any is red. |

## 9. Hand-back for acceptance

The build session gives the acceptance session:

1. The released version number.
2. The slug of one fixture microsite that uses `<Doc>`, `<Toc />`, `<Section>`, `<Sub>`.
3. The address of one fixture writing and one fixture bilingual wiki note that declare `[toc]`.
4. The red run and the green run of the spec in T1.

The acceptance session then measures G1 to G11, M1 to M10, D1 and D2 on the fixtures.
It also converts the cover microsite `wevend-ai-native-software-developer` to the new
components and measures M1 to M10 on it. It reports each criterion as pass or fail with the
measured number.
