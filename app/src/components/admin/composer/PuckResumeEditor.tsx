// PuckResumeEditor —— the Puck canvas for the résumé editor (the fixed section components in
// resume-puck-config). Puck owns the editor state; every edit is forwarded to the parent via onData
// (tracked, not persisted). The parent composer owns Save/SEND/preview/code and the commit-to-storage
// moment — no autosave (owner: "puck 自己的 redux,点 save 就 save"). docs/design/resume-composer-puck.md.
//
// Load: a draft with saved puck_data opens from it; a draft without (agent-created / pre-Puck)
// derives the initial doc from resume_content via toPuckData — old rows just open.

'use client';

import { useState, useCallback } from 'react';
import { Puck, type Data, type Overrides } from '@measured/puck';
import '@measured/puck/puck.css';

import { useResumeEditorConfig } from '@/lib/admin/resume-puck-config';
import { useComposerCodeControl } from '@/lib/admin/composer-code-context';
import { toPuckData, fromPuckData, type PuckData } from '@/lib/admin/resume-puck';
import {
  draftToResumeContent, applyResumeContentToDraft, type DraftModel,
} from '@/lib/admin/draft-model';

// Puck's Data type is component-typed; our PuckData is the structural projection. They match at
// runtime — cast at this one boundary (the pure projection stays Puck-runtime-free + unit-tested).
function asPuckData(pd: PuckData): Data {
  return pd as unknown as Data; // eslint-disable-line @typescript-eslint/consistent-type-assertions
}
function fromData(d: Data): PuckData {
  return d as unknown as PuckData; // eslint-disable-line @typescript-eslint/consistent-type-assertions
}
// puckInitialData —— the document Puck opens with: ALWAYS derived from resume_content, the single
// canonical source. Ignoring any stored puck_data is deliberate — a persisted second copy drifted
// from resume_content (the editor opened an empty puck_data while the listing thumbnail and the
// committed PDF rendered a populated resume_content: "多个 source of truth"). The résumé is a fixed
// template, so resume_content is a complete representation and derives losslessly; the editor is a
// faithful view of it, and Save writes resume_content back (save-draft.ts).
export function puckInitialData(model: DraftModel): Data {
  return asPuckData(toPuckData(draftToResumeContent(model)));
}

// deriveModel —— fold the current Puck document back into the DraftModel (base carries the id + job
// context; the Puck doc carries the edited sections + arrangement). The canonical resume_content the
// typst render + commit use comes from this.
export function deriveModel(base: DraftModel, data: Data): DraftModel {
  return applyResumeContentToDraft(base, fromPuckData(fromData(data)));
}

// Drop Puck's default top bar (the "Page" title + Publish + undo/redo): the composer supplies its own
// action bar (← drafts · Save · code · preview · SEND), so Puck's generic header — whose "Publish"
// does nothing here — is just a confusing second bar. Overriding header to null removes it.
const composerOverrides: Partial<Overrides> = { header: () => <></> };

export function PuckResumeEditor({ initial, onData }: {
  initial: Data;
  onData: (data: Data) => void;
}) {
  // Puck owns the state after this first render; onChange forwards each edit to the parent, which
  // tracks the latest doc for Save/SEND. Nothing persists here.
  const onChange = useCallback((data: Data) => onData(data), [onData]);
  const [data] = useState<Data>(initial);
  // The selected code's QR is fed to the canvas as Puck metadata, so the Header component draws the
  // REAL code's QR while editing (not a placeholder) and re-draws when the owner picks another code.
  // This component only re-renders when qrURL (context) changes, so the inline object is cheap and
  // Puck keeps its edit state (the `data` prop is unchanged).
  const { qrURL } = useComposerCodeControl();
  // The panel labels speak the page's language (one config per locale).
  const config = useResumeEditorConfig();
  return (
    <div data-testid="puck-resume-editor" className="h-full sm-puck-fill">
      <Puck
        config={config} data={data} onChange={onChange}
        overrides={composerOverrides} metadata={{ qrURL }}
      />
    </div>
  );
}
