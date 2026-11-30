// LinkPanel —— the small panel the editor's link tool opens: one labelled address field. Enter
// applies, Esc cancels, an empty apply removes the link, and a bad address is said under the field
// (aria-invalid + aria-describedby). It replaces window.prompt, which could not be themed, named in
// the page's language, or checked. Focus goes back to the editor when the panel closes.

'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { Editor } from '@tiptap/core';
import { useTranslations } from 'next-intl';

import { FieldReason } from '@/components/admin/atoms/FieldReason';
import { ID_INPUT } from '@/lib/ui/identifier-input';

// The schemes a link may use. Anything else (javascript:, a bare word) is refused with a reason.
const ALLOWED = /^(https?:\/\/|mailto:)\S+$/i;

function currentHref(editor: Editor): string {
  const href: unknown = editor.getAttributes('link')['href'];
  return typeof href === 'string' ? href : 'https://';
}

function commit(editor: Editor, url: string): void {
  url === ''
    ? void editor.chain().focus().unsetLink().run()
    : void editor.chain().focus().setLink({ href: url }).run();
}

export function LinkPanel({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const t = useTranslations('adminCorpus.editorToolbar');
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(() => currentHref(editor));
  const [bad, setBad] = useState(false);
  const panel = useRef<HTMLFormElement>(null);
  useEffect(() => { input.current?.select(); input.current?.focus(); }, []);
  // Opening the panel, and the error line appearing under it, must leave both inside the scroller.
  useEffect(() => { panel.current?.scrollIntoView({ block: 'nearest' }); }, [bad]);

  const finish = (url: string) => { commit(editor, url); onClose(); };
  const apply = (e: FormEvent) => {
    e.preventDefault();
    const url = value.trim();
    const ok = url === '' || ALLOWED.test(url);
    setBad(!ok);
    ok && finish(url);
  };
  // Esc is the panel's own: the dialog around the editor must stay open.
  const leave = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    editor.commands.focus();
    onClose();
  };
  const cancel = (e: KeyboardEvent) => { e.key === 'Escape' && leave(e); };
  return (
    <form
      ref={panel} noValidate onSubmit={apply} onKeyDown={cancel} data-testid="bubble-link-panel"
      className="bg-(--color-paper) text-(--color-ink) border border-(--color-ink) p-2 w-72 max-w-[80vw] flex flex-col"
    >
      <label htmlFor={id} className="mono text-meta text-(--color-muted)">{t('linkLabel')}</label>
      <div className="flex items-center gap-2">
        <input
          ref={input} id={id} name="url" type="url" value={value} data-testid="bubble-link-input" {...ID_INPUT}
          onChange={(e) => { setValue(e.target.value); setBad(false); }}
          aria-invalid={bad} aria-describedby={`${id}-why`}
          className="sm-hit min-w-0 flex-1 border border-(--color-muted) bg-(--color-paper) px-2 text-small"
        />
        <button type="submit" data-testid="bubble-link-apply" className="sm-hit mono text-meta px-2 border border-(--color-ink)">
          {t('linkApply')}
        </button>
      </div>
      <FieldReason id={`${id}-why`} text={bad ? t('linkBad') : null} />
    </form>
  );
}
