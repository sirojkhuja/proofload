import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lessonSchema, trafficScenarios } from '@proofload/challenge-schema';
import { formatMetric } from '@proofload/domain';
import { runScenario } from '@proofload/simulator-adapter';

const content = join(import.meta.dirname, '../../../content');
const challenges = readdirSync(join(content, 'challenges'));
const lessons = readdirSync(join(content, 'lessons')).map((file) => ({
  file,
  lesson: lessonSchema.parse(JSON.parse(readFileSync(join(content, 'lessons', file), 'utf8'))),
}));

describe('lessons', () => {
  it('have a clear order', () => {
    const orders = lessons.map((l) => l.lesson.order).toSorted((a, b) => a - b);
    expect(orders).toEqual(orders.map((_, i) => i + 1));
  });

  it.each(lessons)('$file shows what the simulator measures', async ({ file, lesson }) => {
    expect(file).toBe(`${lesson.id}.json`);
    expect(lesson.challenges.filter((id) => !challenges.includes(id))).toEqual([]);
    const { experiment } = lesson;
    for (const variant of [experiment.before, experiment.after]) {
      const scenarios = trafficScenarios(experiment.traffic, variant.design);
      const scenario = scenarios.find((s) => s.id === experiment.scenario);
      if (!scenario) throw new Error(`${lesson.id} has no "${experiment.scenario}" test`);
      const run = await runScenario(variant.design, scenario);
      const shown = variant.measured.map((m) => formatMetric({ key: m.metric, value: m.value }));
      const actual = variant.measured.map((m) => {
        const found = run.systemMetrics.find((s) => s.key === m.metric);
        return found ? formatMetric(found) : `${m.metric} was not measured`;
      });
      expect(shown, `${lesson.id}, ${variant.title}`).toEqual(actual);
    }
  });
});
