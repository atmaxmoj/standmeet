# Ask about a selected passage

Status: built 2026-12-25, not released. Code: `AskSelection.tsx` and `passage.ts` in
`sdk/packages/react/src/chat/`. Spec: `e2e/test/ask-selection.spec.ts`. A14 (a real iPhone) is open.

Owner, 2026-12-25: "我可以在文章中圈词或者段落什么的，然后ask … 就像这个体验一样" (the example is Gemini's
"Ask Gemini" button under a selection).

## 1. Goal

A reader selects a word, a sentence or several paragraphs of an article, presses one button, and
types a question about exactly that text.

## 2. Flow

1. The reader selects text in the body of an essay, a wiki note or a finished piece.
2. When the selection is complete, the button "Ask Sijie" (the owner's first name) appears.
3. The reader presses it. The passage stands above the chat input as a quote with a ✕. The input has
   the focus and keeps its usual placeholder. Nothing is sent.
4. The reader types or speaks a question and sends it. The quote goes with it and leaves the input.
5. The transcript shows the quote above the question.

## 3. Decisions

1. **The button does not send.** The reader's question decides what the answer is about.
2. **Mouse: the button is 8 px below the end of the selection.** It goes above the selection when
   there is no room below. It follows the text on scroll. It hides when the text leaves the screen.
3. **Touch: the button is centred above the ask bar, 44 px high.** The phone's own copy menu and the
   selection handles are beside the text. A button there would collide with them.
   CSS chooses between 2 and 3 (`pointer: coarse`), not a script.
4. **The button is the solid ink bar of the TOC.** A faint one was rejected there ("太不明显").
5. **One quote at a time.** A new one replaces the old one. The typed question stays.
6. **The quote shows at most 2 lines in the input and 3 in the transcript.** All of it is sent.
7. **A quote longer than 2,000 characters is cut and ends with "…".** The agent already knows which
   article the reader is on, and can open it for the rest.
8. **A move to another article removes the quote.** It belongs to the article the reader left.
9. **No button where no question can be sent**: no chat on offer (the gate box), the chat
   waits for the visitor's own key, or the questions of the code are used up.
10. **Esc or a click elsewhere hides the button.** The browser's copy still works.

11. **The button says "Ask {first name}".** The selection can be one word, so "ask about this
    paragraph" was wrong (owner, 2026-12-25). The name comes from the existing rule
    `ownerFirstName` (`app/src/components/visitor/owner-name.ts`): the first word of the owner's
    full name, or the handle when no name is set. There is no separate "how to address me" field.

## 4. Mechanism

1. The feature lives in the SDK (`sdk-chat-inheritance.md`). `<Agent>` gets one optional prop,
   `quoteFrom`: the selector of the text a reader can quote. `ReaderChat` passes `.corpus-content`,
   the one wrapper that every article body has. Without the prop nothing changes, so live microsites
   and the embed stay as they are. A microsite author can opt in with the same prop, in the
   `inline` layout only.
2. The selection must start inside an element that matches `quoteFrom`. What runs past that element
   is left out: a triple click on the last paragraph ends in the block after it.
3. The message carries the quote as a Markdown quote before the question:

   ```
   > the selected text

   the question
   ```

   The owner's conversation list, the copied transcript and a restored conversation keep it without
   a new field. The backend, the database and the wire do not change.
4. `composeMessage` writes the quote and `splitComposedMessage` reads it back. They are already the
   pair that does this for a long paste.
5. A formula is quoted as its TeX source. The browser's plain text of a KaTeX formula holds each
   symbol twice. The conversion follows KaTeX's `contrib/copy-tex`.
6. The press reads the passage before the focus moves, because a phone clears the selection then.
   The focus moves inside the press itself, or iOS does not open the keyboard.
7. `ReaderShell` already reads the instance, so it gives the first name to `ReaderChat`, and
   `ReaderChat` gives it to `<Agent>`. The words around the name exist in every SDK locale. Styles are classes in `chat.css`.

## 5. Out of scope

- A selection inside a chat answer. The same prop can cover it later.
- Several quotes in one question.
- A click on a quote that scrolls the article back to the passage.
- A mark that stays on the passage in the article.

## 6. Acceptance criteria

Viewports: 1920 x 1049 and 1280 x 800 with a mouse, 390 x 760 with touch.

| Id | Criterion | Fails when |
|---|---|---|
| A1 | Select a sentence in an essay, a wiki note and a finished piece. | The button does not appear, or it covers the selected text. |
| A2 | Press the button. | The quote is not the selected text, the input has no focus, the article scrolls, or a message is sent. |
| A3 | Send a question. Read the request body. | It does not hold the passage and the question. |
| A4 | Read the transcript, reload, read it again. | The quote is not separate from the question, or it is lost. |
| A5 | Select text in the chat, the note tree or the top bar. | The button appears. |
| A6 | Press ✕, then send. | The message still holds the quote, or the focus goes to `<body>`. |
| A7 | Quote, then open another article. | The quote is still there. |
| A8 | Select the last visible line, and a line at the right edge. | A part of the button is outside the window. |
| A9 | Phone: height of the button; `scrollWidth`. | Less than 44 px, or more than 390. |
| A10 | Select a paragraph that has a formula. | The quote repeats the symbols. |
| A11 | A visitor who can only go to the gate; a code with no questions left. | The button appears. |
| A12 | A live microsite, before and after. | Anything changed. |
| A13 | One live question about a word that has several meanings in the essay. Read the answer. | The answer is about something other than the passage. |
| A14 | A real iPhone: select, press, type. | The system menu covers the button, or the keyboard does not open. |

The spec for A1 to A11 is written first and is red on the present code.

## 7. Pictures

`e2e/manual-runs/ask-selection/mock.mjs` draws the proposal over the live essay
(`desk-*.png`, `phone-*.png`; not in git).
