// bundled_format.go —— the bundled skill "writing-format": how this instance stores and renders
// text (docs/design/writing-guides-and-rules.md, section 8). It is behaviour of the product, so
// every instance gets it and a release updates it. The owner's own style is the owner's skill.
//
// The body names public tools and states formats; it reaches into no subsystem. The pane example
// is the corpus's own minimal example, written out here because this package imports no domain;
// a test at the composition root fails when the two differ.

package skills

const writingFormatDesc = "Read before you write or edit a wiki entry, an output, a writing or " +
	"a raw note: the multilingual pane structure, how a link resolves, what a title is."

// WritingFormatBody —— the format guide. One instruction per sentence (ASD-STE100): an agent
// reads it before a write.
const WritingFormatBody = `# Writing format

This skill states how this instance stores and renders text. Follow it for each write.
The owner's style is in the owner's own skills. Read them too.

## 1. Find the rules before you write
Call ` + "`rules.list`" + `. Each rule has a level.
- A hard rule refuses the write. Nothing is stored.
- A soft rule stores the text and returns a finding in the receipt.
Call ` + "`rules.check`" + ` to check a text and write nothing.
A refused write lists each finding and the instruction that corrects it.
Correct each finding. Send the write again.
Read the ` + "`rules`" + ` field of an accepted write.
Correct each soft finding with ` + "`corpus.update`" + `.

## 2. Links
Write a link to another entry as ` + "`[[Title]]`" + `.
The text in the brackets is the title of the entry.
Do not write a slug or a path in the brackets. A link resolves by title only.
Write ` + "`[[Title|shown text]]`" + ` to show different text.
A link to a title that does not exist renders as plain text.
A raw note keeps its links as text. The instance resolves them when the note becomes a wiki entry.

## 3. Titles
A title is plain text. Do not put Markdown in a title.
A raw note has no title.
The address of a wiki entry or an output comes from its title and its parent. Do not set an address.

## 4. One note in more than one language
Put each language in a pane. This is the minimum form:

` + "```" + `
> [!i18n]
> > [!lang] en
> > # Title
> > English body.
>
> > [!lang] zh
> > # 标题
> > 中文正文。
` + "```" + `

- Start each line of a pane with ` + "`> > `" + `. Write an empty line of a pane as ` + "`>`" + `.
- Put the whole text of a language in its pane: the heading, the paragraphs, the diagrams.
- Text outside the panes shows in each language.
- Do not leave a pane empty. The write is refused.
- Call ` + "`corpus.check_i18n`" + ` to check the panes and write nothing.

## 5. Diagrams and formulas
Write a diagram as a code fence with the language ` + "`mermaid`" + `.
Write a formula between ` + "`$$`" + ` lines.
In a note with panes, put a diagram in each pane with labels in the language of that pane.

## 6. A long text
Do not send a long text in one call. Your client limits the size of one argument.
To change a stored text:
1. Call ` + "`corpus.outline`" + `. For a writing, call ` + "`writings.outline`" + `.
   It returns the version and the section headings of each language.
2. Call ` + "`get_section`" + ` for the section you change.
3. Call ` + "`patch`" + ` with ` + "`base_version`" + ` and the operations.
   Send only the text that changes.

In an operation, name the pane with ` + "`lang`" + `.
Write the text without the ` + "`> > `" + ` prefix.
A patch in one language does not change the other language.
Send an operation for each pane.
A patch with an old version is refused. Read the section again.
Then send the patch with the new version.

To write a long new text, create it with its first part.
Then add each section with the operation ` + "`insert_section`" + `.
`
