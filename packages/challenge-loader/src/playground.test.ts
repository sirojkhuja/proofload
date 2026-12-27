import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  initialParams,
  trafficScenarios,
  type Challenge,
  type Traffic,
} from '@proofload/challenge-schema';
import type { Architecture } from '@proofload/domain';
import { GENERAL_RULES, runRules } from '@proofload/evaluator';
import { checkWithEngine, runScenario } from '@proofload/simulator-adapter';
import { loadPlayground, unknownSentences } from './index.ts';

const read = (): any =>
  JSON.parse(
    readFileSync(join(import.meta.dirname, '../../../content/playground/playground.json'), 'utf8'),
  );
const loaded = loadPlayground(read());
if (!loaded.ok) throw new Error(JSON.stringify(loaded.issues, null, 2));
const { components, examples } = loaded.playground;
const quiet: Traffic = {
  rps: 50,
  readPercent: 50,
  durationS: 10,
  clientTimeoutMs: 1000,
  spike: 1,
  failure: null,
};

describe('playground', () => {
  it.each(components.map((c) => [c.kind, c] as const))('can simulate a new %s', (kind, c) => {
    const node = (id: string, k: string) => {
      const params = initialParams(components.find((x) => x.kind === k)!);
      return { id, kind: k, pos: [0, 0] as [number, number], params };
    };
    // A queue only feeds workers, so it cannot be the only component.
    const design: Architecture = {
      schema: 'loadsketch/design@1',
      name: 'Test',
      nodes: [node('users', 'client'), ...(kind === 'client' ? [] : [node('it', kind)])],
      edges: [{ from: 'users', to: kind === 'client' ? 'api' : 'it' }],
    };
    if (kind === 'client') design.nodes.push(node('api', 'service'));
    expect(c.group).toBeTruthy();
    expect(checkWithEngine(design, trafficScenarios(quiet, design)[0])).toEqual([]);
  });

  it.each(examples.map((e) => [e.id, e] as const))('%s works in normal traffic', async (_id, e) => {
    const [normal] = trafficScenarios({ ...e.traffic, durationS: 10 }, e.design);
    const run = await runScenario(e.design, normal);
    const success = run.systemMetrics.find((m) => m.key === 'success_rate')!.value;
    expect(success).toBeGreaterThan(99.5);
  });

  it.each(examples.map((e) => [e.id, e] as const))(
    '%s causes only messages that can be translated',
    async (_id, e) => {
      const challenge = { components, connectionSettings: [] } as unknown as Challenge;
      const targets = e.design.nodes.filter((n) => n.kind !== 'client');
      for (const [i, node] of targets.entries()) {
        const type = (['down', 'slow'] as const)[i % 2];
        const traffic = { ...e.traffic, durationS: 10, failure: { componentId: node.id, type } };
        const scenario = trafficScenarios(traffic, e.design).at(-1)!;
        const runs = [await runScenario(e.design, scenario)];
        // Without its connections, a component causes other advice.
        const edges = e.design.edges.filter((c) => c.from !== node.id);
        const rules = [e.design, { ...e.design, edges }].flatMap((d) =>
          runRules(challenge, d, scenario, GENERAL_RULES),
        );
        expect(unknownSentences({ rules, runs }), node.id).toEqual([]);
      }
    },
  );

  it('has a rubric item for every question', () => {
    const { questions, rubric } = loaded.playground;
    const asked = questions.flatMap((q) => q.rubricItemIds);
    expect(asked.toSorted()).toEqual(rubric.items.map((i) => i.id).toSorted());
  });

  it('breaks only the chosen component', () => {
    const { design, traffic } = examples.find((e) => e.id === 'unreliable-partner')!;
    const scenarios = trafficScenarios(traffic, design);
    expect(scenarios.map((s) => s.title)).toEqual(['Normal traffic', 'Slow: Suggestions']);
    expect(scenarios[1].faults).toMatchObject([{ type: 'slow', targetId: 'partner' }]);
  });

  it('points to a setting that the engine does not have', () => {
    const data = read();
    data.components[1].editable[0].param = 'colour';
    const result = loadPlayground(data);
    expect(!result.ok && result.issues.map((i) => i.pointer)).toContain(
      '/components/1/editable/0/param',
    );
  });
});
