import { z } from 'zod';
import { reviewResponseSchema } from '@proofload/review-contracts';
import {
  METRICS,
  architectureSchema,
  idSchema,
  paramValueSchema,
  type MetricKey,
  type ParamValue,
} from '@proofload/domain';

const version = z.string().regex(/^\d+\.\d+\.\d+$/, 'Use a version such as 1.0.0');
const text = (max: number) => z.string().min(1).max(max);
const systemMetrics = Object.entries(METRICS)
  .filter(([, m]) => m.scope === 'system')
  .map(([key]) => key) as [MetricKey, ...MetricKey[]];

export const requirementSchema = z
  .strictObject({
    id: idSchema,
    label: text(120),
    /** Measures only this group of users. Works with `success_rate`. */
    client: idSchema.optional(),
    metric: z.enum(systemMetrics),
    operator: z.enum(['lte', 'gte']),
    /** Percentages are 0 to 100. */
    value: z.number(),
    scenarios: z.array(idSchema).min(1),
  })
  .refine((r) => !r.client || r.metric === 'success_rate', {
    path: ['client'],
    message: 'only success_rate can be measured for one group of users',
  });
export type Requirement = z.infer<typeof requirementSchema>;

/** Shows a setting only while another setting has this value. */
const whenSchema = z.strictObject({ param: text(40), value: text(40) });

/** What a learner may set on a connection. */
export const connectionSettingSchema = z.enum(['timeoutMs', 'retries', 'fallback']);
export type ConnectionSetting = z.infer<typeof connectionSettingSchema>;

/** A setting the learner may change, and how far. */
export const editableParamSchema = z.strictObject({
  param: text(40),
  label: text(60),
  help: text(240),
  min: z.number().int(),
  max: z.number().int(),
  /** Value of a newly added component. Defaults to `min`. */
  initial: z.number().int().optional(),
  /** The learner sees 0 to 100. The design stores 0 to 1, as the engine expects. */
  percent: z.boolean().default(false),
  when: whenSchema.optional(),
});
export type EditableParam = z.infer<typeof editableParamSchema>;

/** The value to store for a number the learner sees, and back. */
export const toStored = (e: Pick<EditableParam, 'percent'>, shown: number): number =>
  e.percent ? shown / 100 : shown;
export const toShown = (e: Pick<EditableParam, 'percent'>, stored: number): number =>
  e.percent ? Math.round(stored * 100) : stored;

/** A setting with a few named options, such as how a limit is shared. */
export const choiceParamSchema = z.strictObject({
  param: text(40),
  label: text(60),
  help: text(240),
  options: z
    .array(z.strictObject({ value: text(40), label: text(80) }))
    .min(2)
    .max(6),
  /** Value of a newly added component. */
  initial: text(40),
  when: whenSchema.optional(),
});

export const allowedComponentSchema = z.strictObject({
  kind: text(40),
  label: text(40),
  /** A heading in the playground’s long list of components. */
  group: text(40).optional(),
  description: text(240),
  maxCount: z.number().int().min(1).max(20),
  /** Fixed by the challenge. The learner cannot change these. */
  given: z.record(z.string(), paramValueSchema).default({}),
  editable: z.array(editableParamSchema).default([]),
  choices: z.array(choiceParamSchema).default([]),
  /** Complexity points: `base` once, plus `per` for each unit of the named setting. */
  cost: z.strictObject({
    base: z.number().min(0),
    per: z.record(z.string(), z.number().min(0)).default({}),
  }),
});
export type AllowedComponent = z.infer<typeof allowedComponentSchema>;

/** The settings of a newly added component. */
export const initialParams = (c: AllowedComponent): Record<string, ParamValue> => ({
  ...c.given,
  ...Object.fromEntries(c.editable.map((e) => [e.param, toStored(e, e.initial ?? e.min)])),
  ...Object.fromEntries(c.choices.map((o) => [o.param, o.initial])),
});

export const questionSchema = z.strictObject({
  id: idSchema,
  prompt: text(400),
  help: text(300).optional(),
  rubricItemIds: z.array(idSchema).min(1),
});
export type Question = z.infer<typeof questionSchema>;

export const challengeSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: idSchema,
  version,
  title: text(100),
  summary: text(240),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
  estimatedMinutes: z.number().int().min(5).max(180),
  topics: z.array(text(40)).min(1).max(8),
  learningObjectives: z.array(text(200)).min(1).max(8),
  brief: z.array(text(800)).min(1).max(6),
  requirements: z.strictObject({
    functional: z.array(text(200)).min(1),
    nonFunctional: z.array(requirementSchema).min(1),
    budgetPoints: z.number().int().min(1),
  }),
  traffic: z.strictObject({
    averageReadRps: z.number().min(0),
    averageWriteRps: z.number().min(0),
    description: text(300),
  }),
  assumptions: z.array(text(300)).min(1),
  outOfScope: z.array(text(200)).min(1),
  components: z.array(allowedComponentSchema).min(2),
  /** What the learner may set on connections. Nothing by default. */
  connectionSettings: z.array(connectionSettingSchema).default([]),
  prediction: z.strictObject({
    prompt: text(300),
    options: z
      .array(z.strictObject({ id: idSchema, label: text(160) }))
      .min(2)
      .max(5),
  }),
  questions: z.array(questionSchema).min(1).max(4),
  /** File names, without .json, in the order they run. */
  scenarios: z.array(idSchema).min(1),
  solutions: z.array(idSchema).min(2),
  flawed: z.array(idSchema).min(2),
  start: architectureSchema,
});
export type Challenge = z.infer<typeof challengeSchema>;

/** Every component of a kind, or only the one with this id if the design has it. */
const target = { targetKind: text(40), targetId: idSchema.optional() };
const window = { atS: z.number().min(0), forS: z.number().min(0.1) };
export const faultSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('down'),
    ...target,
    instance: z.number().int().min(0).optional(),
    ...window,
  }),
  z.strictObject({
    type: z.literal('slow'),
    ...target,
    instance: z.number().int().min(0).optional(),
    multiplier: z.number().min(1).max(100),
    ...window,
  }),
  z.strictObject({ type: z.literal('spike'), multiplier: z.number().min(1).max(100), ...window }),
  /** Traffic grows evenly to this many times normal, and stays there. */
  z.strictObject({ type: z.literal('ramp'), multiplier: z.number().min(1).max(100), ...window }),
]);

export const scenarioSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: idSchema,
  version,
  title: text(80),
  question: text(240),
  /** Runs only when the design contains this component kind. */
  onlyWith: text(40).optional(),
  run: z.strictObject({
    seed: z.number().int().min(0),
    durationS: z.number().min(5).max(120),
    warmupS: z.number().min(0).max(60),
    rps: z.number().min(1).max(100_000),
    readRatio: z.number().min(0).max(1),
    clientTimeoutMs: z.number().min(1).max(60_000),
    /** Each user group's share of the traffic, by component id. Needed with several groups. */
    mix: z.record(idSchema, z.number().min(0)).optional(),
    keys: z
      .strictObject({
        count: z.number().int().min(1).max(1_000_000),
        zipf: z.number().min(0).max(3),
      })
      .optional(),
  }),
  faults: z.array(faultSchema).default([]),
  /** Settings this scenario forces on every component of a kind, such as an empty cache. */
  overrides: z
    .array(z.strictObject({ kind: text(40), params: z.record(z.string(), paramValueSchema) }))
    .default([]),
  limitations: z.array(text(300)).default([]),
});
export type ScenarioFile = z.infer<typeof scenarioSchema>;

export const rubricSchema = z.strictObject({
  schemaVersion: z.literal(1),
  version,
  items: z
    .array(
      z.strictObject({
        id: idSchema,
        title: text(80),
        /** What a strong answer shows. Describe reasoning, never a required technology. */
        strongAnswer: text(600),
        /** A mistake or gap reviewers should look for. */
        watchFor: text(400),
        evidence: z.array(z.enum(['simulation', 'structure', 'answer'])).min(1),
      }),
    )
    .min(1)
    .max(10),
});
export type Rubric = z.infer<typeof rubricSchema>;

export const hintsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  /** Ordered from a nudge to nearly the answer. */
  hints: z
    .array(z.strictObject({ title: text(80), text: text(600) }))
    .min(1)
    .max(6),
});

export const solutionSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: idSchema,
  title: text(80),
  role: z.enum(['reference', 'alternative']),
  summary: text(400),
  explanation: z.array(text(800)).min(1),
  preferWhen: z.array(text(240)).min(1),
  tradeoffs: z.array(text(240)).min(1),
  notModelled: z.array(text(240)).min(1),
  design: architectureSchema,
});
export type Solution = z.infer<typeof solutionSchema>;

export const flawedSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: idSchema,
  title: text(80),
  reason: text(400),
  expected: z.strictObject({
    failedRequirements: z
      .array(z.strictObject({ requirementId: idSchema, scenarioId: idSchema }))
      .default([]),
    failedRules: z.array(text(60)).default([]),
  }),
  design: architectureSchema,
});
export type FlawedDesign = z.infer<typeof flawedSchema>;

/** A written example that shows what a review looks like without an API key. */
export const sampleReviewSchema = z.strictObject({
  schemaVersion: z.literal(1),
  /** The solution or flawed design that the example is about. */
  design: idSchema,
  note: text(300),
  answers: z.record(z.string(), text(1000)),
  review: reviewResponseSchema,
});
export type SampleReview = z.infer<typeof sampleReviewSchema>;

export interface ChallengePackage {
  challenge: Challenge;
  rubric: Rubric;
  hints: { title: string; text: string }[];
  scenarios: ScenarioFile[];
  solutions: Solution[];
  flawed: FlawedDesign[];
  sampleReview: SampleReview;
}
