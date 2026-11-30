// useParentPublished —— whether a note's parent is "everyone" (true) or "people with a code" (false);
// null while it is unknown (no parent asked for, or the read is still on its way / failed). The row
// carries only its own tier, so the parent is read once with the same call the editor uses.

'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';

import { adminAPI } from '@/lib/api/admin';

const ParentSchema = z.object({ published: z.boolean() });

export function useParentPublished(parentId: string | null | undefined): boolean | null {
  const [published, setPublished] = useState<boolean | null>(null);
  useEffect(() => {
    if (!parentId) return undefined;
    let live = true;
    adminAPI.get(`/corpus/wiki/${parentId}`, ParentSchema)
      .then((p) => { if (live) setPublished(p.published); })
      .catch(() => undefined); // unknown stays null: the row then draws no warning
    return () => { live = false; };
  }, [parentId]);
  return parentId ? published : null;
}
