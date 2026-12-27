import { z } from 'zod';
import { METRICS, architectureSchema, idSchema, type MetricKey } from '@proofload/domain';
import { trafficSchema } from './playground.ts';

const text = (max: number) => z.string().min(1).max(max);
const metric = z.enum(Object.keys(METRICS) as [MetricKey, ...MetricKey[]]);

const variantSchema = z.strictObject({
  title: text(60),
  design: architectureSchema,
  /** What the simulator measured. A test runs the design and compares. */
  measured: z
    .array(z.strictObject({ metric, value: z.number() }))
    .min(1)
    .max(4),
});

/** One idea, one experiment and one question. Reading it takes a few minutes. */
export const lessonSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: idSchema,
  order: z.number().int().min(1),
  title: text(80),
  summary: text(200),
  minutes: z.number().int().min(1).max(15),
  sections: z
    .array(z.strictObject({ heading: text(80), paragraphs: z.array(text(600)).min(1).max(4) }))
    .min(1)
    .max(4),
  experiment: z.strictObject({
    intro: text(400),
    traffic: trafficSchema,
    /** Which of the playground's tests the numbers come from. */
    scenario: z.enum(['normal', 'peak', 'failure']),
    before: variantSchema,
    after: variantSchema,
    conclusion: text(400),
  }),
  question: z.strictObject({
    prompt: text(300),
    options: z
      .array(
        z.strictObject({
          id: idSchema,
          label: text(200),
          correct: z.boolean(),
          explanation: text(300),
        }),
      )
      .min(2)
      .max(4)
      .refine((o) => o.filter((x) => x.correct).length === 1, 'needs exactly one correct option'),
  }),
  /** Challenges that use this idea. */
  challenges: z.array(idSchema).min(1).max(4),
});
export type Lesson = z.infer<typeof lessonSchema>;
