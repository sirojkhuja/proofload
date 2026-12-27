import type { Challenge, Requirement, ScenarioFile } from '@proofload/challenge-schema';
import {
  BACKGROUND_METRICS,
  type Architecture,
  type MetricKey,
  type SimulationEvidence,
} from '@proofload/domain';
import { scenarioApplies } from '@proofload/simulator-adapter';
import { hasBlockingFailure, type RuleResult } from './rules.ts';

export interface RequirementResult {
  requirementId: string;
  scenarioId: string;
  label: string;
  target: Pick<Requirement, 'metric' | 'operator' | 'value'>;
  /** Missing when the scenario did not run or measured nothing. */
  actual?: number;
  status: 'pass' | 'fail' | 'not_applicable' | 'not_run';
}

export interface Outcome {
  passed: boolean;
  requirements: RequirementResult[];
}

export const meets = (r: Pick<Requirement, 'operator' | 'value'>, actual: number): boolean =>
  r.operator === 'lte' ? actual <= r.value : actual >= r.value;

const systemMetric = (run: SimulationEvidence, key: MetricKey): number | undefined =>
  run.systemMetrics.find((m) => m.key === key)?.value;

/** The deterministic result. Nothing the AI returns is an input here. */
export function evaluateOutcome(
  challenge: Challenge,
  scenarios: ScenarioFile[],
  design: Architecture,
  rules: RuleResult[],
  runs: SimulationEvidence[],
): Outcome {
  const requirements = challenge.requirements.nonFunctional.flatMap((requirement) =>
    requirement.scenarios.map((scenarioId): RequirementResult => {
      const { id, label, metric, operator, value } = requirement;
      const base = {
        requirementId: id,
        scenarioId,
        label,
        target: { metric, operator, value },
      };
      const scenario = scenarios.find((s) => s.id === scenarioId);
      if (scenario && !scenarioApplies(design, scenario)) {
        return { ...base, status: 'not_applicable' };
      }
      if (BACKGROUND_METRICS.has(metric) && !design.nodes.some((n) => n.kind === 'queue')) {
        return { ...base, status: 'not_applicable' };
      }
      const run = runs.find((r) => r.scenarioId === scenarioId);
      if (!run) return { ...base, status: 'not_run' };
      const actual = requirement.client
        ? run.componentMetrics
            .find((c) => c.componentId === requirement.client)
            ?.metrics.find((m) => m.key === 'client_success_rate')?.value
        : (systemMetric(run, metric) ??
          // Without replacement answers, every successful answer is a complete one.
          (metric === 'full_answer_rate' ? systemMetric(run, 'success_rate') : undefined));
      // A run in which nothing succeeded has no latency, and must not pass a latency target.
      if (actual === undefined) return { ...base, status: 'fail' };
      const truncated = run.diagnostics.some((d) => d.code === 'truncated');
      return {
        ...base,
        actual,
        status: !truncated && meets(requirement, actual) ? 'pass' : 'fail',
      };
    }),
  );
  return {
    passed:
      !hasBlockingFailure(rules) &&
      requirements.every((r) => r.status === 'pass' || r.status === 'not_applicable'),
    requirements,
  };
}
