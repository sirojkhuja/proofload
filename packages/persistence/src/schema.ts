import { z } from 'zod';
import { trafficSchema } from '@proofload/challenge-schema';
import { METRICS, designDocumentSchema, type MetricKey } from '@proofload/domain';
import { reviewReportSchema } from '@proofload/review-contracts';

// Checks saved work that comes from outside this browser, such as an imported file. Unknown fields
// are dropped, so a file from a newer version can still be read.

const key = z.string().regex(/^(playground:)?[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
const metric = z.enum(Object.keys(METRICS) as [MetricKey]);
const metrics = z.array(z.object({ key: metric, value: z.number() }));

const evidenceSchema = z.object({
  runId: z.string(),
  designHash: z.string(),
  scenarioId: z.string(),
  scenarioVersion: z.string(),
  engineVersion: z.string(),
  seed: z.number(),
  startedAt: z.string(),
  durationMs: z.number(),
  measuredSeconds: z.number(),
  systemMetrics: metrics,
  componentMetrics: z.array(z.object({ componentId: z.string(), name: z.string(), metrics })),
  diagnostics: z.array(
    z.object({ code: z.string(), message: z.string(), componentId: z.string().optional() }),
  ),
  frames: z.array(
    z.object({
      t: z.number(),
      offeredRps: z.number(),
      okRps: z.number(),
      failedRps: z.number(),
      p95Ms: z.number(),
      components: z.record(z.string(), z.object({ utilization: z.number(), queue: z.number() })),
      connections: z.record(z.string(), z.object({ rps: z.number(), failShare: z.number() })),
    }),
  ),
  assumptions: z.array(z.string()),
  limitations: z.array(z.string()),
});

const testResultSchema = z.object({
  designHash: z.string(),
  challengeVersion: z.string(),
  rules: z.array(
    z.object({
      ruleId: z.string(),
      title: z.string(),
      status: z.enum(['pass', 'warn', 'fail']),
      message: z.string(),
      componentIds: z.array(z.string()),
    }),
  ),
  runs: z.array(evidenceSchema),
  outcome: z.object({
    passed: z.boolean(),
    requirements: z.array(
      z.object({
        requirementId: z.string(),
        scenarioId: z.string(),
        label: z.string(),
        target: z.object({ metric, operator: z.enum(['gte', 'lte']), value: z.number() }),
        actual: z.number().optional(),
        status: z.enum(['pass', 'fail', 'not_applicable', 'not_run']),
      }),
    ),
  }),
  traffic: trafficSchema.optional(),
});

export const draftSchema = z.object({
  challengeId: key,
  schemaVersion: z.literal(1),
  document: designDocumentSchema,
  prediction: z.string().optional(),
  answers: z.record(z.string(), z.string()),
  hintsShown: z.number(),
  solutionsUnlocked: z.boolean(),
  result: testResultSchema.optional(),
  review: reviewReportSchema.optional(),
  traffic: trafficSchema.optional(),
});

export const attemptSchema = testResultSchema.extend({
  id: z.string().min(1).max(80),
  challengeId: key,
  createdAt: z.iso.datetime(),
  number: z.number().optional(),
  document: designDocumentSchema,
  complexityPoints: z.number().optional(),
});

export const doneSchema = z.object({
  id: z.string().regex(/^(challenge|lesson):[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/),
  at: z.iso.datetime(),
});
