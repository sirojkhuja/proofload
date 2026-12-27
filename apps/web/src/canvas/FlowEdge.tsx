import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import type { Frame } from '@proofload/domain';
import { t } from '../app/language.ts';

export type FlowEdgeType = Edge<
  { live?: Frame['connections'][string]; carries: 'all' | 'read' | 'write' },
  'flow'
>;

/** More traffic means more dots, on a log scale so 100 and 20,000 per second both read well. */
export const dotCount = (rps: number): number =>
  rps < 1 ? 0 : Math.min(7, Math.max(1, Math.round(Math.log10(rps) * 1.6)));

export function FlowEdge(props: EdgeProps<FlowEdgeType>) {
  const { id, data, selected } = props;
  const [path, labelX, labelY] = getBezierPath(props);
  const live = data?.live;
  const dots = live ? dotCount(live.rps) : 0;
  // Any real failure shows at least one failed dot, even when it is a small share.
  const failed =
    live && live.failShare > 0.005 ? Math.max(1, Math.round(dots * live.failShare)) : 0;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        className={selected ? 'edge selected' : 'edge'}
        interactionWidth={24}
      />
      <g className="dots" aria-hidden="true">
        {Array.from({ length: dots }, (_, i) => (
          <circle key={i} r={i < failed ? 5 : 4} className={i < failed ? 'dot failed' : 'dot'}>
            <animateMotion
              dur="1.8s"
              begin={`${(-1.8 * i) / dots}s`}
              repeatCount="indefinite"
              path={path}
            />
          </circle>
        ))}
      </g>
      {(live || data?.carries !== 'all') && (
        // Above the line and one item per row, because the gap between components is narrow.
        <EdgeLabelRenderer>
          <div
            className={failed > 0 ? 'edge-label failed' : 'edge-label'}
            style={{ transform: `translate(-50%, -100%) translate(${labelX}px, ${labelY - 10}px)` }}
          >
            {data?.carries === 'read' && <span>{t('reads only')}</span>}
            {data?.carries === 'write' && <span>{t('writes only')}</span>}
            {live && <span>{t('{n}/s', { n: Math.round(live.rps) })}</span>}
            {live && failed > 0 && (
              <span>{t('{n}% fail', { n: Math.max(1, Math.round(live.failShare * 100)) })}</span>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
