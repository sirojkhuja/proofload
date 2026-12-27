import { describe, expect, it } from 'vitest';
import { challengeSchema, scenarioSchema, solutionSchema } from '@proofload/challenge-schema';
import type { Architecture, SimulationEvidence } from '@proofload/domain';
import challengeJson from '../../../content/challenges/rate-limiter/challenge.json' with { type: 'json' };
import flood from '../../../content/challenges/rate-limiter/scenarios/flood.json' with { type: 'json' };
import solution from '../../../content/challenges/rate-limiter/solutions/limit-per-client.json' with { type: 'json' };
import { evaluateOutcome, runRules } from './index.ts';

const challenge = challengeSchema.parse(challengeJson);
const scenario = scenarioSchema.parse(flood);
const good = solutionSchema.parse(solution).design;
const problems = (change: (d: Architecture) => void) => {
  const design = structuredClone(good);
  change(design);
  return runRules(challenge, design, scenario).filter((r) => r.status === 'fail');
};

describe('rules with several groups of users', () => {
  it('names the group that is cut off', () => {
    const found = problems((d) => (d.edges.find((e) => e.from === 'script')!.on = 'read'));
    expect(found).toMatchObject([
      {
        ruleId: 'writes-reach-database',
        message: 'No write path connects Partner script to a place that stores data.',
      },
    ]);
  });

  it('does not allow a group to be removed or added', () => {
    const removed = problems((d) => {
      d.nodes = d.nodes.filter((n) => n.id !== 'script');
      d.edges = d.edges.filter((e) => e.from !== 'script');
    });
    expect(removed.map((r) => r.ruleId)).toEqual(['original-users']);
    const swapped = problems((d) => {
      d.nodes.find((n) => n.id === 'script')!.id = 'nobody';
      d.edges.find((e) => e.from === 'script')!.from = 'nobody';
    });
    expect(swapped.map((r) => r.ruleId)).toContain('original-users');
  });

  it('accepts only the options the challenge offers', () => {
    const found = problems((d) => (d.nodes.find((n) => n.id === 'limit')!.params!.scope = 'vip'));
    expect(found.map((r) => r.ruleId)).toContain('setting-range');
  });
});

it('judges a target for one group by that group alone', () => {
  const run = {
    scenarioId: 'flood',
    systemMetrics: [
      { key: 'success_rate', value: 20 },
      { key: 'p95_latency_ms', value: 60 },
    ],
    componentMetrics: [
      { componentId: 'apps', name: 'apps', metrics: [{ key: 'client_success_rate', value: 100 }] },
    ],
    diagnostics: [],
  } as unknown as SimulationEvidence;
  const rules = runRules(challenge, good, scenario);
  const { requirements } = evaluateOutcome(challenge, [scenario], good, rules, [run]);
  expect(requirements.find((r) => r.requirementId === 'apps-in-flood')).toMatchObject({
    actual: 100,
    status: 'pass',
  });
});
