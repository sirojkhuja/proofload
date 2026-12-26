import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { componentName, type Component, type Frame } from '@proofload/domain';
import { KindIcon } from '../ui/icons.tsx';

export type ComponentNodeType = Node<
  {
    component: Component;
    live?: Frame['components'][string];
    highlighted: boolean;
    problem: boolean;
  },
  'component'
>;

/** Kinds without processing slots are never "busy", so they show no load bar. */
const HAS_SLOTS = new Set(['service', 'cache', 'database', 'worker']);

function size({ kind, params }: Component): string {
  if (kind === 'database') {
    const replicas = Number(params?.replicas ?? 0);
    return replicas === 0
      ? 'primary only'
      : `primary + ${replicas} replica${replicas > 1 ? 's' : ''}`;
  }
  if (kind === 'rate_limiter')
    return `${Number(params?.ratePerSec).toLocaleString('en-US')}/s ${params?.scope === 'per_client' ? 'per client' : 'shared'}`;
  const n = params?.instances;
  return typeof n === 'number' ? `${n} instance${n === 1 ? '' : 's'}` : '';
}

export function ComponentNode({ data, selected }: NodeProps<ComponentNodeType>) {
  const { component, live, highlighted, problem } = data;
  const load = live && HAS_SLOTS.has(component.kind) ? Math.min(100, live.utilization) : undefined;
  const level = load === undefined ? '' : load >= 90 ? 'full' : load >= 70 ? 'high' : 'ok';
  const classes = [
    'node',
    selected && 'selected',
    highlighted && 'highlighted',
    problem && 'problem',
    level,
  ];
  return (
    <div className={classes.filter(Boolean).join(' ')}>
      {component.kind !== 'client' && <Handle type="target" position={Position.Left} />}
      <div className="node-top">
        <KindIcon kind={component.kind} />
        <div>
          <strong>{componentName(component)}</strong>
          <span>{size(component)}</span>
        </div>
      </div>
      {load !== undefined && (
        <div className="load">
          <div className="load-track">
            <div className="load-fill" style={{ width: `${load}%` }} />
          </div>
          <span>
            {Math.round(load)}% busy
            {live && live.queue >= 1
              ? `, ${Math.round(live.queue).toLocaleString('en-US')} waiting`
              : ''}
          </span>
        </div>
      )}
      {component.kind !== 'database' && <Handle type="source" position={Position.Right} />}
    </div>
  );
}
