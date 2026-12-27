import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import { connectionId } from '@proofload/domain';
import { nameOf, t } from '../app/language.ts';
import { useWorkspace, useWorkspaceApi } from '../challenge/workspace.ts';
import { ComponentNode, type ComponentNodeType } from './ComponentNode.tsx';
import { FlowEdge, type FlowEdgeType } from './FlowEdge.tsx';

const nodeTypes = { component: ComponentNode };
const edgeTypes = { flow: FlowEdge };
/** Read out by screen readers. */
const ARIA = {
  'node.a11yDescription.default': t('Press Enter to select a component, and Delete to remove it.'),
  'edge.a11yDescription.default': t('Press Enter to select a connection, and Delete to remove it.'),
};

/** A view of the design document. Every lasting change goes through the workspace store. */
function Flow() {
  const api = useWorkspaceApi();
  const design = useWorkspace((w) => w.document.design);
  const selection = useWorkspace((w) => w.selection);
  const highlighted = useWorkspace((w) => w.highlighted);
  const playback = useWorkspace((w) => w.playback);
  const result = useWorkspace((w) => w.result);
  const rules = useWorkspace((w) => w.rules);
  const flow = useReactFlow();
  const [message, setMessage] = useState<string | null>(null);

  const frame = playback
    ? result?.runs.find((r) => r.scenarioId === playback.scenarioId)?.frames[playback.frame]
    : undefined;

  const fromStore = useMemo(
    (): ComponentNodeType[] =>
      design.nodes.map((n) => ({
        id: n.id,
        type: 'component',
        position: { x: n.pos[0], y: n.pos[1] },
        selected: selection?.type === 'component' && selection.id === n.id,
        ariaLabel: t('{name}. Press Enter to select, or use the arrow keys to move it.', {
          name: nameOf(n),
        }),
        data: {
          component: n,
          live: frame?.components[n.id],
          highlighted: highlighted.includes(n.id),
          problem: rules.some((r) => r.status === 'fail' && r.componentIds.includes(n.id)),
        },
      })),
    [design, selection, frame, highlighted, rules],
  );
  // React Flow reports positions many times while dragging. Keep those local until the drop.
  const [nodes, setNodes] = useState(fromStore);
  useEffect(() => {
    setNodes((old) => fromStore.map((n) => ({ ...old.find((o) => o.id === n.id), ...n })));
  }, [fromStore]);

  const edges = useMemo((): FlowEdgeType[] => {
    const labelOf = (id: string) => {
      const node = design.nodes.find((n) => n.id === id);
      return node ? nameOf(node) : id;
    };
    return design.edges.map((e) => {
      const id = connectionId(e);
      return {
        id,
        type: 'flow',
        source: e.from,
        target: e.to,
        selected: selection?.type === 'connection' && selection.id === id,
        ariaLabel: t('{from} to {to}', { from: labelOf(e.from), to: labelOf(e.to) }),
        data: { live: frame?.connections[id], carries: e.on ?? 'all' },
      };
    });
  }, [design, selection, frame]);

  const onNodesChange = (changes: NodeChange<ComponentNodeType>[]) => {
    // The store owns the selection. React Flow only asks for changes, by click or by keyboard.
    const picked = changes.find((c) => c.type === 'select' && c.selected);
    if (picked?.type === 'select') api.getState().select({ type: 'component', id: picked.id });
    setNodes((old) =>
      applyNodeChanges(
        changes.filter((c) => c.type !== 'select' && c.type !== 'remove'),
        old,
      ),
    );
    // Arrow keys move a node without a drag, so save when a change says it is finished.
    const moved = changes.filter(
      (c) => c.type === 'position' && c.dragging === false && c.position,
    );
    if (moved.length === 0) return;
    const positions = Object.fromEntries(
      moved.flatMap((c) =>
        c.type === 'position' && c.position
          ? [[c.id, [Math.round(c.position.x), Math.round(c.position.y)] as [number, number]]]
          : [],
      ),
    );
    const { document } = api.getState();
    const changed = document.design.nodes.some((n) => {
      const next = positions[n.id];
      return next && (next[0] !== n.pos[0] || next[1] !== n.pos[1]);
    });
    if (changed) api.getState().move(positions);
  };

  const onEdgesChange = (changes: EdgeChange<FlowEdgeType>[]) => {
    const picked = changes.find((c) => c.type === 'select' && c.selected);
    if (picked?.type === 'select') api.getState().select({ type: 'connection', id: picked.id });
  };

  // Fit again when a component is added or removed, or when the space changes size.
  const box = useRef<HTMLDivElement>(null);
  const count = design.nodes.length;
  useEffect(() => {
    const fit = () => void flow.fitView({ padding: 0.15, maxZoom: 1.1 });
    const later = setTimeout(fit, 60);
    const observer = new ResizeObserver(fit);
    if (box.current) observer.observe(box.current);
    return () => {
      clearTimeout(later);
      observer.disconnect();
    };
  }, [flow, count]);

  return (
    <div className="flow" ref={box}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        ariaLabelConfig={ARIA}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onPaneClick={() => api.getState().select(null)}
        onConnect={({ source, target }) => setMessage(api.getState().connect(source, target))}
        onConnectStart={() => setMessage(null)}
        onNodesDelete={(gone) => gone.forEach((n) => api.getState().removeComponent(n.id))}
        onEdgesDelete={(gone) => {
          const ids = new Set(api.getState().document.design.edges.map(connectionId));
          gone.filter((e) => ids.has(e.id)).forEach((e) => api.getState().disconnect(e.id));
        }}
        deleteKeyCode={['Backspace', 'Delete']}
        multiSelectionKeyCode={null}
        selectionKeyCode={null}
        zoomOnScroll={false}
        preventScrolling={false}
        panOnDrag
        minZoom={0.3}
        maxZoom={1.6}
        fitView
      >
        <Background gap={24} size={1.5} />
      </ReactFlow>
      <div className="zoom" role="group" aria-label={t('Zoom')}>
        <button type="button" onClick={() => void flow.zoomOut()} aria-label={t('Zoom out')}>
          −
        </button>
        <button type="button" onClick={() => void flow.fitView({ padding: 0.15 })}>
          {t('Fit')}
        </button>
        <button type="button" onClick={() => void flow.zoomIn()} aria-label={t('Zoom in')}>
          +
        </button>
      </div>
      <p className="canvas-message" role="status">
        {message}
      </p>
    </div>
  );
}

export const Canvas = () => (
  <ReactFlowProvider>
    <Flow />
  </ReactFlowProvider>
);
