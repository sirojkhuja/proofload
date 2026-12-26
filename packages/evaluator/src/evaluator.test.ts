import { describe, expect, it } from 'vitest';
import type { Architecture, SimulationEvidence } from '@proofload/domain';
import type { ChallengePackage } from '@proofload/challenge-schema';
import challengeJson from '../../../content/challenges/url-shortener/challenge.json' with { type: 'json' };
import normal from '../../../content/challenges/url-shortener/scenarios/normal.json' with { type: 'json' };
import peak from '../../../content/challenges/url-shortener/scenarios/peak.json' with { type: 'json' };
import cold from '../../../content/challenges/url-shortener/scenarios/cache-cold.json' with { type: 'json' };
import down from '../../../content/challenges/url-shortener/scenarios/cache-down.json' with { type: 'json' };
import rubricJson from '../../../content/challenges/url-shortener/rubric.json' with { type: 'json' };
import solution from '../../../content/challenges/url-shortener/solutions/cache-and-replicas.json' with { type: 'json' };
import {
  challengeSchema,
  rubricSchema,
  scenarioSchema,
  solutionSchema,
} from '@proofload/challenge-schema';
import { buildEvidenceRegistry, designCost, evaluateOutcome, runRules } from './index.ts';

const challenge = challengeSchema.parse(challengeJson);
const scenarios = [normal, peak, cold, down].map((s) => scenarioSchema.parse(s));
const good = solutionSchema.parse(solution).design;
const edit = (change: (d: Architecture) => void): Architecture => {
  const copy = structuredClone(good);
  change(copy);
  return copy;
};
const failures = (design: Architecture) =>
  runRules(challenge, design, scenarios[0])
    .filter((r) => r.status !== 'pass')
    .map((r) => r.ruleId);
const run = (scenarioId: string, success: number, p95?: number): SimulationEvidence => ({
  runId: scenarioId,
  designHash: 'x',
  scenarioId,
  scenarioVersion: '1.0.0',
  engineVersion: 'test',
  seed: 1,
  startedAt: '',
  durationMs: 1,
  measuredSeconds: 1,
  systemMetrics: [
    { key: 'success_rate', value: success },
    ...(p95 === undefined ? [] : [{ key: 'p95_latency_ms' as const, value: p95 }]),
  ],
  componentMetrics: [
    { componentId: 'db', name: 'db', metrics: [{ key: 'utilization', value: 41 }] },
  ],
  diagnostics: [],
  frames: [],
  assumptions: [],
  limitations: [],
});
const allRuns = [
  run('normal', 100, 60),
  run('peak', 100, 60),
  run('cache-cold', 100, 60),
  run('cache-down', 100, 60),
];

describe('rules', () => {
  it('accepts the reference design', () => {
    expect(failures(good)).toEqual([]);
    expect(designCost(challenge, good)).toBe(23);
  });

  it.each<[string, (d: Architecture) => void, string]>([
    ['a kind that is not offered', (d) => (d.nodes[4].kind = 'sharded_db'), 'allowed-components'],
    ['a changed fixed setting', (d) => (d.nodes[4].params!.connections = 500), 'fixed-settings'],
    ['an extra hidden setting', (d) => (d.nodes[2].params!.autoscale = 'on'), 'fixed-settings'],
    ['a value out of range', (d) => (d.nodes[2].params!.instances = 500), 'setting-range'],
    ['a missing write path', (d) => (d.edges[3].on = 'read'), 'writes-reach-database'],
    ['a missing read path', (d) => (d.edges[3].on = 'write'), 'reads-reach-database'],
    ['a connection to nothing', (d) => (d.edges[0].to = 'ghost'), 'engine-valid'],
    [
      'a single service instance',
      (d) => (d.nodes[2].params!.instances = 1),
      'single-service-instance',
    ],
    ['an unused component', (d) => d.edges.splice(2, 1), 'unused-components'],
  ])('reports %s', (_name, change, rule) => {
    expect(failures(edit(change))).toContain(rule);
  });

  const cacheAdvice = (design: Architecture) =>
    runRules(challenge, design, scenarios[0]).find((r) => r.ruleId === 'cache-receives-reads');

  it.each([
    ['direct', 2],
    ['upstream', 1],
  ] as const)('warns when the %s connection carries only writes to the cache', (_label, edge) => {
    const design = edit((d) => (d.edges[edge].on = 'write'));
    expect(cacheAdvice(design)).toMatchObject({
      status: 'warn',
      componentIds: ['cache'],
      message: expect.stringContaining('only writes'),
    });
  });

  it('does not warn about a cache that receives reads but not writes', () => {
    const design = edit((d) => (d.edges[2].on = 'read'));
    expect(cacheAdvice(design)?.status).toBe('pass');
  });

  it('leaves a disconnected cache to the unused-components rule', () => {
    const design = edit((d) => d.edges.splice(2, 1));
    expect(failures(design)).toEqual(['unused-components']);
  });

  it('does not change the design it checks', () => {
    const before = structuredClone(good);
    runRules(challenge, good, scenarios[0]);
    expect(good).toEqual(before);
  });
});

describe('outcome', () => {
  const rules = runRules(challenge, good, scenarios[0]);

  it('passes only when every requirement and rule passes', () => {
    expect(evaluateOutcome(challenge, scenarios, good, rules, allRuns).passed).toBe(true);
    const slow = allRuns.map((r) => (r.scenarioId === 'peak' ? run('peak', 100, 201) : r));
    expect(evaluateOutcome(challenge, scenarios, good, rules, slow).passed).toBe(false);
    const blocked = rules.map((r, i) => (i === 0 ? { ...r, status: 'fail' as const } : r));
    expect(evaluateOutcome(challenge, scenarios, good, blocked, allRuns).passed).toBe(false);
  });

  it('does not pass when a scenario has not run', () => {
    expect(evaluateOutcome(challenge, scenarios, good, rules, allRuns.slice(0, 2)).passed).toBe(
      false,
    );
  });

  it('fails a latency target when nothing succeeded', () => {
    const outage = allRuns.map((r) => (r.scenarioId === 'peak' ? run('peak', 0) : r));
    const result = evaluateOutcome(challenge, scenarios, good, rules, outage);
    expect(
      result.requirements.find(
        (r) => r.requirementId === 'fast-redirects' && r.scenarioId === 'peak',
      )?.status,
    ).toBe('fail');
  });
});

describe('evidence registry', () => {
  it('gives every fact a unique id and leaves out empty answers', () => {
    const rules = runRules(challenge, good, scenarios[0]);
    const pack = {
      challenge,
      scenarios,
      rubric: rubricSchema.parse(rubricJson),
    } as ChallengePackage;
    const items = buildEvidenceRegistry({
      pack,
      design: good,
      rules,
      runs: allRuns,
      outcome: evaluateOutcome(challenge, scenarios, good, rules, allRuns),
      answers: { bottleneck: 'The database.', tradeoff: '   ' },
    });
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining([
        'sim:normal:db:utilization',
        'req:fast-redirects:peak',
        'rule:complexity-budget',
        'rubric:capacity',
        'answer:bottleneck',
      ]),
    );
    expect(ids).not.toContain('answer:tradeoff');
    expect(items.find((i) => i.id === 'sim:normal:db:utilization')?.text).toBe(
      'Link database, busy, Normal day: 41%.',
    );
  });
});
