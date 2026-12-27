import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { Component, Frame } from '@proofload/domain';
import { STORES } from '@proofload/evaluator';
import { nameOf, plural, t } from '../app/language.ts';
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
const HAS_SLOTS = new Set([
  'service',
  'cache',
  'database',
  'worker',
  'api_gateway',
  'function',
  'custom',
  'sharded_db',
  'object_storage',
]);

function size({ kind, params }: Component): string {
  if (kind === 'database') {
    const replicas = Number(params?.replicas ?? 0);
    return replicas === 0
      ? t('primary only')
      : plural(replicas, 'primary + {n} replica', 'primary + {n} replicas');
  }
  if (kind === 'rate_limiter') {
    const n = Number(params?.ratePerSec);
    return params?.scope === 'per_client' ? t('{n}/s per client', { n }) : t('{n}/s shared', { n });
  }
  if (kind === 'sharded_db') return plural(Number(params?.shards ?? 4), '{n} shard', '{n} shards');
  if (kind === 'cdn')
    return t('answers {n}% of reads', { n: Math.round(Number(params?.hitRatio ?? 0.8) * 100) });
  const n = params?.instances;
  if (typeof n !== 'number') return '';
  if (params?.autoscale === 'on')
    return plural(Number(params.maxInstances), '{min} to {n} instance', '{min} to {n} instances', {
      min: n,
    });
  return plural(n, '{n} instance', '{n} instances');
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
          <strong>{nameOf(component)}</strong>
          <span>{size(component)}</span>
        </div>
      </div>
      {load !== undefined && (
        <div className="load">
          <div className="load-track">
            <div className="load-fill" style={{ width: `${load}%` }} />
          </div>
          <span>
            {t('{n}% busy', { n: Math.round(load) })}
            {live && live.queue >= 1 && `, ${t('{n} waiting', { n: Math.round(live.queue) })}`}
          </span>
        </div>
      )}
      {!STORES.has(component.kind) && <Handle type="source" position={Position.Right} />}
    </div>
  );
}
