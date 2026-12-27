import type { ScenarioFile } from '@proofload/challenge-schema';
import type { Architecture } from '@proofload/domain';
import {
  parseDesign,
  parseScenario,
  type Design,
  type Issue,
  type Scenario,
} from '../vendor/loadsketch/schema/design.ts';

/** The engine cannot run this design. The messages are safe to show to the learner. */
export class DesignError extends Error {
  readonly issues: { message: string; componentId?: string }[];
  constructor(issues: { message: string; componentId?: string }[]) {
    super(issues.map((i) => i.message).join(' '));
    this.name = 'DesignError';
    this.issues = issues;
  }
}

/** A cache failure cannot be tested on a design without a cache. */
export const scenarioApplies = (design: Architecture, scenario: ScenarioFile): boolean =>
  !scenario.onlyWith || design.nodes.some((n) => n.kind === scenario.onlyWith);

const toError = (issues: Issue[]): DesignError =>
  new DesignError(
    issues
      .filter((i) => i.level === 'error')
      .map((i) => ({ message: i.message, ...(i.node ? { componentId: i.node } : {}) })),
  );

/**
 * Turns a design and a challenge scenario into engine input. Scenarios name component kinds, not
 * ids, so the same scenario works for every learner's design.
 */
export function prepareRun(
  architecture: Architecture,
  file: ScenarioFile,
): { design: Design; scenario: Scenario; warnings: Issue[]; assumptions: string[] } {
  const copy = structuredClone(architecture);
  const assumptions: string[] = [];

  for (const { kind, params } of file.overrides) {
    const targets = copy.nodes.filter((n) => n.kind === kind);
    for (const node of targets) node.params = { ...node.params, ...params };
    if (targets.length > 0) {
      const names = targets.map((n) => n.label || n.id).join(', ');
      assumptions.push(`This scenario changes the settings of ${names} for the test only.`);
    }
  }

  const { seed, durationS, warmupS, rps, readRatio, clientTimeoutMs, keys, mix } = file.run;
  if (mix) {
    // The engine accepts weights up to 1000, and only their ratio matters.
    const top = Math.max(...Object.values(mix));
    for (const node of copy.nodes) {
      const share = Object.hasOwn(mix, node.id) ? mix[node.id] : undefined;
      if (node.kind === 'client' && share !== undefined && top > 0) {
        node.params = { ...node.params, weight: (share / top) * 1000 };
      }
    }
  }

  const parsedDesign = parseDesign(copy);
  if (!parsedDesign.ok) throw toError(parsedDesign.issues);

  const events = file.faults.flatMap((fault): unknown[] => {
    if (fault.type === 'spike') return [fault];
    if (fault.type === 'ramp') {
      const { multiplier, ...ramp } = fault;
      return [{ ...ramp, toMultiplier: multiplier }];
    }
    const { targetKind, targetId, ...event } = fault;
    return copy.nodes
      .filter((n) => n.kind === targetKind && (!targetId || n.id === targetId))
      .map((n) => ({ ...event, node: n.id }));
  });
  const parsedScenario = parseScenario(
    {
      schema: 'loadsketch/scenario@1',
      name: file.title,
      seed,
      durationS,
      warmupS,
      traffic: { rps, readRatio, clientTimeoutMs },
      ...(keys ? { keys } : {}),
      ...(events.length > 0 ? { events } : {}),
    },
    parsedDesign.value,
  );
  if (!parsedScenario.ok) throw toError(parsedScenario.issues);

  return {
    design: parsedDesign.value,
    scenario: parsedScenario.value,
    warnings: parsedDesign.issues,
    assumptions,
  };
}
