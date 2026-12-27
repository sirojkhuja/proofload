import { z } from 'zod';

/** Component and connection ids. The simulation engine uses the same rule. */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/;
export const idSchema = z
  .string()
  .regex(ID_PATTERN, 'Use letters, digits, "_" or "-", starting with a letter or digit (max 48).');

/** Limits on imported designs, so a hostile or broken file cannot freeze the page. */
export const DESIGN_LIMITS = { fileBytes: 200_000, nodes: 60, edges: 200 } as const;

const durationSchema = z.strictObject({ mean: z.number(), cv: z.number().optional() });
export const paramValueSchema = z.union([z.number(), z.string().max(60), durationSchema]);
export type ParamValue = z.infer<typeof paramValueSchema>;

export const componentSchema = z.strictObject({
  id: idSchema,
  kind: z.string().min(1).max(40),
  label: z.string().max(60).optional(),
  pos: z.tuple([z.number(), z.number()]),
  params: z.record(z.string(), paramValueSchema).optional(),
});
export type Component = z.infer<typeof componentSchema>;

export const connectionSchema = z.strictObject({
  id: idSchema.optional(),
  from: idSchema,
  to: idSchema,
  on: z.enum(['all', 'read', 'write']).optional(),
  timeoutMs: z.number().min(0).max(600_000).optional(),
  retries: z.number().int().min(0).max(10).optional(),
  /** When a call fails for good, answer with a simple replacement instead of an error. */
  fallback: z.enum(['off', 'on']).optional(),
});
export type Connection = z.infer<typeof connectionSchema>;

/** The architecture itself: the subset of `loadsketch/design@1` that Proofload supports. */
export const architectureSchema = z.strictObject({
  schema: z.literal('loadsketch/design@1'),
  name: z.string().min(1).max(120),
  nodes: z.array(componentSchema).max(DESIGN_LIMITS.nodes),
  edges: z.array(connectionSchema).max(DESIGN_LIMITS.edges),
});
export type Architecture = z.infer<typeof architectureSchema>;

/** The envelope that is saved, exported and evaluated. The canvas is only a view of it. */
export const designDocumentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: z.string().min(1).max(80),
  challengeId: idSchema,
  challengeVersion: z.string().max(20),
  title: z.string().min(1).max(120),
  design: architectureSchema,
  updatedAt: z.iso.datetime(),
});
export type DesignDocument = z.infer<typeof designDocumentSchema>;

/** A connection's stable id. Findings and simulation results refer to it. */
export const connectionId = (c: Connection): string =>
  c.id ?? `${c.from}->${c.to}${c.on && c.on !== 'all' ? `:${c.on}` : ''}`;

export const componentName = (c: Pick<Component, 'id' | 'label'>): string => c.label || c.id;
