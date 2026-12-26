import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ScenarioFile } from '@proofload/challenge-schema';
import type { Architecture, SimulationEvidence } from '@proofload/domain';
import upstream from '../vendor/loadsketch/UPSTREAM.json' with { type: 'json' };
import { DesignError, checkWithEngine, paramProblem, prepareRun, runScenario } from './index.ts';

const scenario: ScenarioFile = {
  schemaVersion: 1,
  id: 'test',
  version: '1.0.0',
  title: 'Test',
  question: 'Does it work?',
  run: { seed: 7, durationS: 8, warmupS: 2, rps: 1000, readRatio: 0.9, clientTimeoutMs: 1000 },
  faults: [],
  overrides: [],
  limitations: [],
};
const design = (connections: number): Architecture => ({
  schema: 'loadsketch/design@1',
  name: 'Test',
  nodes: [
    { id: 'users', kind: 'client', pos: [0, 0] },
    { id: 'api', kind: 'service', pos: [200, 0], params: { instances: 2 } },
    { id: 'db', kind: 'database', pos: [400, 0], params: { connections } },
  ],
  edges: [
    { from: 'users', to: 'api' },
    { from: 'api', to: 'db' },
  ],
});
const metric = (e: SimulationEvidence, key: string): number | undefined =>
  e.systemMetrics.find((m) => m.key === key)?.value;

const strip = ({ startedAt: _s, durationMs: _d, ...rest }: SimulationEvidence) => rest;

describe('vendored engine', () => {
  it('matches the recorded upstream files', () => {
    for (const [file, hash] of Object.entries(upstream.files)) {
      const bytes = readFileSync(new URL(`../vendor/loadsketch/${file}`, import.meta.url));
      expect(createHash('sha256').update(bytes).digest('hex'), file).toBe(hash);
    }
  });
});

describe('runScenario', () => {
  it('is reproducible', async () => {
    const [a, b] = [
      await runScenario(design(20), scenario),
      await runScenario(design(20), scenario),
    ];
    expect(strip(a)).toEqual(strip(b));
  });

  it('shows an undersized database as the bottleneck, in English', async () => {
    const healthy = await runScenario(design(20), scenario);
    const starved = await runScenario(design(1), scenario);
    expect(metric(healthy, 'success_rate')).toBeGreaterThan(99.9);
    expect(metric(starved, 'success_rate')).toBeLessThan(60);
    const [first] = starved.diagnostics;
    expect(first).toMatchObject({ code: 'bottleneck', componentId: 'db' });
    expect(first.message).toMatch(/^[\x20-\x7E]+$/);
  });

  it('does not invent latency when nothing succeeds', async () => {
    const outage: ScenarioFile = {
      ...scenario,
      faults: [{ type: 'down', targetKind: 'service', atS: 0, forS: 100 }],
    };
    const run = await runScenario(design(20), outage);
    expect(metric(run, 'success_rate')).toBe(0);
    expect(metric(run, 'p95_latency_ms')).toBeUndefined();
  });

  it('applies faults by component kind and can be cancelled', async () => {
    const fault: ScenarioFile = {
      ...scenario,
      faults: [{ type: 'slow', targetKind: 'database', multiplier: 5, atS: 1, forS: 2 }],
    };
    expect(prepareRun(design(20), fault).scenario.events).toEqual([
      { type: 'slow', multiplier: 5, atS: 1, forS: 2, node: 'db' },
    ]);
    await expect(
      runScenario(design(20), scenario, { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('several groups of users', () => {
  it('splits the traffic by the mix and measures each group', async () => {
    const two = design(20);
    two.nodes.push({ id: 'bot', kind: 'client', pos: [0, 100] });
    two.nodes.push({
      id: 'limit',
      kind: 'rate_limiter',
      pos: [100, 100],
      params: { ratePerSec: 100, burst: 100 },
    });
    two.edges.push({ from: 'bot', to: 'limit' }, { from: 'limit', to: 'api' });
    const mixed = { ...scenario, run: { ...scenario.run, mix: { users: 1500, bot: 500 } } };
    expect(prepareRun(two, mixed).design.nodes.find((n) => n.id === 'users')?.params?.weight).toBe(
      1000,
    );
    const run = await runScenario(two, mixed);
    const success = (id: string) =>
      run.componentMetrics
        .find((c) => c.componentId === id)
        ?.metrics.find((m) => m.key === 'client_success_rate')?.value;
    expect(success('users')).toBeGreaterThan(99.9);
    // About 250 requests per second against a limit of 100.
    expect(success('bot')).toBeGreaterThan(30);
    expect(success('bot')).toBeLessThan(50);
  });
});

describe('invalid input', () => {
  it('explains what is wrong', async () => {
    const broken = design(20);
    broken.edges.push({ from: 'api', to: 'ghost' });
    expect(checkWithEngine(broken, scenario).length).toBeGreaterThan(0);
    await expect(runScenario(broken, scenario)).rejects.toBeInstanceOf(DesignError);
    expect(paramProblem('service', 'instances', 1.5)).toMatch(/whole number/);
    expect(paramProblem('service', 'colour', 1)).toMatch(/no setting/);
    expect(paramProblem('service', 'instances', 4)).toBeNull();
  });
});
