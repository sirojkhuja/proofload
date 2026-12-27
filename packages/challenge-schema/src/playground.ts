import { z } from 'zod';
import { architectureSchema, idSchema, type Architecture } from '@proofload/domain';
import {
  allowedComponentSchema,
  questionSchema,
  rubricSchema,
  type ScenarioFile,
} from './schema.ts';

/** What the learner tests a playground design with. */
export const trafficSchema = z.strictObject({
  rps: z.number().int().min(1).max(100_000),
  readPercent: z.number().int().min(0).max(100),
  durationS: z.number().int().min(10).max(120),
  clientTimeoutMs: z.number().int().min(10).max(60_000),
  /** How much the traffic grows in the traffic peak test. 1 leaves that test out. */
  spike: z.number().int().min(1).max(100),
  failure: z
    .strictObject({ componentId: idSchema, type: z.enum(['down', 'slow', 'one-down']) })
    .nullable(),
});
export type Traffic = z.infer<typeof trafficSchema>;

export const playgroundSchema = z.strictObject({
  schemaVersion: z.literal(1),
  components: z.array(allowedComponentSchema).min(2),
  examples: z
    .array(
      z.strictObject({
        id: idSchema,
        title: z.string().min(1).max(80),
        summary: z.string().min(1).max(200),
        traffic: trafficSchema,
        design: architectureSchema,
      }),
    )
    .min(1),
  /** The same for every design. The first one asks for the goal, because there are no targets. */
  questions: z.array(questionSchema).min(1).max(4),
  rubric: rubricSchema,
});
export type Playground = z.infer<typeof playgroundSchema>;

const SLOWER = 20;

/** The tests for a playground design: normal traffic, and a peak and a failure if chosen. */
export function trafficScenarios(traffic: Traffic, design: Architecture): ScenarioFile[] {
  const { rps, readPercent, durationS, clientTimeoutMs, spike, failure } = traffic;
  const broken = design.nodes.find((n) => n.id === failure?.componentId);
  const name = broken ? broken.label || broken.id : '';
  // The trouble starts after a third of the test and lasts a third, so recovery is visible.
  const window = { atS: Math.round(durationS / 3), forS: Math.round(durationS / 3) };
  const scenario = (
    id: string,
    title: string,
    question: string,
    faults: ScenarioFile['faults'],
  ): ScenarioFile => ({
    schemaVersion: 1,
    id,
    version: '1.0.0',
    title,
    question,
    run: {
      seed: 1,
      durationS,
      // Early trouble must still be measured.
      warmupS: Math.min(4, Math.floor(durationS / 5)),
      rps,
      readRatio: readPercent / 100,
      clientTimeoutMs,
    },
    faults,
    overrides: [],
    limitations: [],
  });
  const scenarios = [
    scenario('normal', 'Normal traffic', 'Does it work when nothing is wrong?', []),
  ];
  if (spike > 1) {
    scenarios.push(
      scenario('peak', 'Traffic peak', `Does it survive ${spike} times more traffic?`, [
        { type: 'spike', multiplier: spike, ...window },
      ]),
    );
  }
  if (broken && failure) {
    const target = { targetKind: broken.kind, targetId: broken.id, ...window };
    const [title, question, fault]: [string, string, ScenarioFile['faults'][number]] =
      failure.type === 'slow'
        ? [
            `Slow: ${name}`,
            `What happens when ${name} is ${SLOWER} times slower?`,
            { type: 'slow', multiplier: SLOWER, ...target },
          ]
        : failure.type === 'one-down'
          ? [
              `One instance down: ${name}`,
              `What happens when one instance of ${name} stops?`,
              { type: 'down', instance: 0, ...target },
            ]
          : [
              `Failure: ${name}`,
              `What happens while ${name} does not work?`,
              { type: 'down', ...target },
            ];
    scenarios.push(scenario('failure', title.slice(0, 80), question, [fault]));
  }
  return scenarios;
}

/** What `trafficScenarios` can say, with placeholders. Translations use these as their keys. */
export const TRAFFIC_MESSAGES: string[] = [
  'Normal traffic',
  'Does it work when nothing is wrong?',
  'Traffic peak',
  'Does it survive {times} times more traffic?',
  'Slow: {name}',
  'What happens when {name} is {times} times slower?',
  'One instance down: {name}',
  'What happens when one instance of {name} stops?',
  'Failure: {name}',
  'What happens while {name} does not work?',
];
