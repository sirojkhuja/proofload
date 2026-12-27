import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { challengeSchema, scenarioSchema } from '@proofload/challenge-schema';
import type { Architecture, SimulationEvidence } from '@proofload/domain';
import { evaluateOutcome, runRules } from './index.ts';

const read = (path: string): any =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../../content/challenges', path), 'utf8'));
const load = (id: string) => {
  const challenge = challengeSchema.parse(read(`${id}/challenge.json`));
  const scenario = scenarioSchema.parse(read(`${id}/scenarios/${challenge.scenarios[0]}.json`));
  return { challenge, scenario };
};
const problem = (id: string, design: Architecture, ruleId: string) => {
  const { challenge, scenario } = load(id);
  return runRules(challenge, design, scenario).find((r) => r.ruleId === ruleId);
};

describe('connection settings', () => {
  it('allows only what the challenge offers', () => {
    const { design } = read('slow-partner/solutions/time-limit.json');
    expect(problem('slow-partner', design, 'connection-settings')?.status).toBe('pass');

    const other: Architecture = structuredClone(read('photo-sharing/challenge.json').start);
    other.edges[0].retries = 2;
    expect(problem('photo-sharing', other, 'connection-settings')).toMatchObject({
      status: 'fail',
      message: '"retries" cannot be set between Visitors and Load balancer.',
    });
  });
});

describe('stores', () => {
  it('fails when one of several stores is read but never written', () => {
    const { design } = read('news-feed/flawed/empty-feeds.json');
    expect(problem('news-feed', design, 'stores-are-filled')).toMatchObject({
      status: 'fail',
      componentIds: ['feeds'],
    });
    const { design: filled } = read('news-feed/solutions/prepare-on-write.json');
    expect(problem('news-feed', filled, 'stores-are-filled')?.status).toBe('pass');
  });
});

describe('percentages', () => {
  it('compares the number that the learner sees with the limits', () => {
    const design: Architecture = structuredClone(
      read('lunch-rush/solutions/start-early.json').design,
    );
    const api = design.nodes.find((n) => n.id === 'api')!;
    expect(problem('lunch-rush', design, 'setting-range')?.status).toBe('pass');
    api.params!.targetUtil = 0.99;
    expect(problem('lunch-rush', design, 'setting-range')?.message).toBe(
      'Target load (%) on Order service must be a whole number from 20 to 95.',
    );
  });
});

describe('advice from the simulator', () => {
  it('explains a setting that has no effect, without failing the design', () => {
    const { design } = read('live-scores/flawed/setting-without-effect.json');
    expect(problem('live-scores', design, 'simulator-advice')).toMatchObject({
      status: 'warn',
      componentIds: ['cache'],
    });
  });
});

describe('background work', () => {
  const run = (systemMetrics: SimulationEvidence['systemMetrics']): SimulationEvidence => ({
    runId: 'x',
    designHash: 'x',
    scenarioId: 'normal',
    scenarioVersion: '1.0.0',
    engineVersion: 'x',
    seed: 1,
    startedAt: '',
    durationMs: 0,
    measuredSeconds: 1,
    systemMetrics,
    componentMetrics: [],
    diagnostics: [],
    frames: [],
    assumptions: [],
    limitations: [],
  });
  const statusOf = (
    id: string,
    design: Architecture,
    requirement: string,
    r: SimulationEvidence,
  ) => {
    const { challenge, scenario } = load(id);
    return evaluateOutcome(challenge, [scenario], design, [], [r]).requirements.find(
      (x) => x.requirementId === requirement && x.scenarioId === 'normal',
    )?.status;
  };

  it('has no job targets without a queue, but must be measured with one', () => {
    const { design: direct } = read('order-emails/flawed/customer-waits.json');
    const { design: queued } = read('order-emails/solutions/queue-and-workers.json');
    expect(statusOf('order-emails', direct, 'emails-sent', run([]))).toBe('not_applicable');
    expect(statusOf('order-emails', queued, 'emails-sent', run([]))).toBe('fail');
  });

  it('counts every success as complete when no answer was replaced', () => {
    const { start } = read('slow-partner/challenge.json');
    const measured = run([{ key: 'success_rate', value: 100 }]);
    expect(statusOf('slow-partner', start, 'complete-pages', measured)).toBe('pass');
  });
});
