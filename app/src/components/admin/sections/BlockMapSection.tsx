// BlockMapSection —— the plugins group's block map: the composition drawn as a dependency graph.
//
// A block depends on another when it requires a seam that one provides; the map draws that graph
// so the owner sees the whole composition — including what relies on what (an edge INTO a node
// means something relies on it, which is what locks a block's Active toggle). It's a mermaid
// flowchart (the design's choice: the graph has shared nodes a chain/tree renderer can't draw),
// reusing the app's MermaidBlock. Data is blocks.graph (useBlockGraph); this stays a thin render.
//
// Node labels are names a person reads: a supplier's plain name (adminIntegrations.supplierName),
// else the title from the blocks list or the supplier catalog, else its id.

'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';

import { LoadRegion } from '@/components/admin/ListPane';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { MermaidBlock } from '@standmeet/sdk';
import { useBlockGraph, mermaidSource, type GraphNode } from '@/lib/admin/use-block-graph';
import { useBlocks } from '@/lib/admin/use-blocks';
import { useSupplierCatalog } from '@/lib/admin/use-supplier-catalog';

// useNodeLabel —— id → the name to draw: a supplier's plain name, else the title the blocks list
// or the supplier catalog gives it (the name its card shows), else the id.
// useNodeLabel —— each node's readable name, and whether it is a service (a supplier-catalog
// entry) rather than a tool, so the map can draw the two kinds differently.
function useNodeLabel(): { labelOf: (id: string) => string; isService: (id: string) => boolean } {
  const { rows, ensureLoaded } = useBlocks();
  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);
  const { entries } = useSupplierCatalog();
  const plain = useTranslations('adminIntegrations.supplierName');
  const titles = new Map([...entries, ...rows].flatMap((e): [string, string][] => (e.title ? [[e.id, e.title]] : [])));
  const services = new Set(entries.map((e) => e.id));
  return {
    labelOf: (id) => (plain.has(id) ? plain(id) : titles.get(id) ?? id),
    isService: (id) => services.has(id),
  };
}

export function BlockMapSection() {
  const { nodes, status, ensureLoaded } = useBlockGraph();
  useEffect(() => { void ensureLoaded(); }, [ensureLoaded]);
  return (
    // One root, not a fragment: the shell makes each of its children a subgrid.
    <div>
      <SectionHeader slug="blockMap" />
      {/* sg-stack: the lead and the graph are 48 apart, the same space every settings screen keeps
          under its lead (it sat 5px above the frame). */}
      <div className="sg-stack">
        <BlockMapLead />
        {/* One LoadRegion from the first render until the graph is read: a failure is announced
            inside it, and "empty" is never said before the read lands. */}
        {status === 'ready'
          ? <BlockMapGraph nodes={nodes} />
          : <LoadRegion><BlockMapFailed show={status === 'error'} /></LoadRegion>}
      </div>
    </div>
  );
}

function BlockMapFailed({ show }: { show: boolean }) {
  return show ? <BlockMapMsg testid="block-map-error" k="error" /> : null;
}

// BlockMapLead — how to read the map, said once above it.
function BlockMapLead() {
  const t = useTranslations('adminIntegrations.blockMap');
  return <p className="font-serif text-body text-(--color-muted) sg-prose">{t('lead')}</p>;
}

function BlockMapMsg({ testid, k }: { testid: string; k: 'error' | 'empty' }) {
  const t = useTranslations('adminIntegrations.blockMap');
  return <p data-testid={testid} className="mono text-meta text-(--color-muted)">{t(k)}</p>;
}

function BlockMapGraph({ nodes }: { nodes: readonly GraphNode[] }) {
  const { labelOf, isService } = useNodeLabel();
  return nodes.length === 0
    ? <BlockMapMsg testid="block-map-empty" k="empty" />
    : (
      <div
        data-testid="block-map-graph"
        className="crosshair ch-tl ch-br p-4 bg-(--color-surface)"
      >
        <MermaidBlock source={mermaidSource(nodes, labelOf, isService)} />
      </div>
    );
}
