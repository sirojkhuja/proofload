/** Metrics the engine really measures. Do not add one the adapter cannot fill. */
export const METRICS = {
  success_rate: {
    label: 'Successful requests',
    unit: '%',
    scope: 'system',
    basis: 'measured',
    definition: 'Share of user requests in the measured period that succeeded.',
  },
  throughput_rps: {
    label: 'Completed requests',
    unit: '/s',
    scope: 'system',
    basis: 'measured',
    definition: 'Successful user requests per simulated second.',
  },
  p50_latency_ms: {
    label: 'Typical response (p50)',
    unit: 'ms',
    scope: 'system',
    basis: 'measured',
    definition: 'Half of successful requests were faster than this. Includes network time.',
  },
  p95_latency_ms: {
    label: 'Slow response (p95)',
    unit: 'ms',
    scope: 'system',
    basis: 'measured',
    definition: '95% of successful requests were faster than this. Includes network time.',
  },
  p99_latency_ms: {
    label: 'Slowest 1% (p99)',
    unit: 'ms',
    scope: 'system',
    basis: 'measured',
    definition: '99% of successful requests were faster than this. Includes network time.',
  },
  full_answer_rate: {
    label: 'Complete answers',
    unit: '%',
    scope: 'system',
    basis: 'measured',
    definition: 'Share of user requests that succeeded without a replacement answer.',
  },
  job_finish_rate: {
    label: 'Background jobs finished',
    unit: '%',
    scope: 'system',
    basis: 'measured',
    definition: 'Of the jobs that left the queue or still wait in it, the share that finished.',
  },
  job_delay_p95_ms: {
    label: 'Background delay (p95)',
    unit: 'ms',
    scope: 'system',
    basis: 'measured',
    definition: '95% of finished background jobs were done this soon after they entered the queue.',
  },
  lost_writes: {
    label: 'Lost changes',
    unit: '',
    scope: 'system',
    basis: 'measured',
    definition: 'Changes that users were told are saved, but that disappeared in a failure.',
  },
  retries: {
    label: 'Retries',
    unit: '',
    scope: 'system',
    basis: 'measured',
    definition: 'Extra attempts made on all connections in the measured period.',
  },
  utilization: {
    label: 'Busy',
    unit: '%',
    scope: 'component',
    basis: 'measured',
    definition: 'Average share of processing slots in use in the measured period.',
  },
  peak_utilization: {
    label: 'Busiest moment',
    unit: '%',
    scope: 'component',
    basis: 'measured',
    definition: 'Slots in use during the busiest one-second window.',
  },
  max_queue: {
    label: 'Longest queue',
    unit: '',
    scope: 'component',
    basis: 'measured',
    definition: 'Most requests waiting at one instance at the same time.',
  },
  failed_here: {
    label: 'Failures',
    unit: '',
    scope: 'component',
    basis: 'measured',
    definition: 'Requests rejected or failed by this component itself.',
  },
  client_success_rate: {
    label: 'Successful requests',
    unit: '%',
    scope: 'component',
    basis: 'measured',
    definition: 'Share of the requests from this group of users that succeeded.',
  },
  hit_ratio: {
    label: 'Cache hits',
    unit: '%',
    scope: 'component',
    basis: 'measured',
    definition: 'Share of cache reads answered without the database.',
  },
} as const;
export type MetricKey = keyof typeof METRICS;

/** Only a design with a queue has background work to measure. */
export const BACKGROUND_METRICS: ReadonlySet<MetricKey> = new Set([
  'job_finish_rate',
  'job_delay_p95_ms',
]);

export interface Metric {
  key: MetricKey;
  /** Percentages are 0 to 100. */
  value: number;
}

export interface ComponentMetrics {
  componentId: string;
  name: string;
  metrics: Metric[];
}

export interface SimulationDiagnostic {
  code: string;
  message: string;
  componentId?: string;
}

/** One second of the run, used to animate the diagram and draw the chart. */
export interface Frame {
  t: number;
  offeredRps: number;
  okRps: number;
  failedRps: number;
  p95Ms: number;
  components: Record<string, { utilization: number; queue: number }>;
  connections: Record<string, { rps: number; failShare: number }>;
}

export interface SimulationEvidence {
  runId: string;
  designHash: string;
  scenarioId: string;
  scenarioVersion: string;
  engineVersion: string;
  seed: number;
  startedAt: string;
  durationMs: number;
  measuredSeconds: number;
  systemMetrics: Metric[];
  componentMetrics: ComponentMetrics[];
  diagnostics: SimulationDiagnostic[];
  frames: Frame[];
  assumptions: string[];
  limitations: string[];
}

export type EvidenceKind =
  | 'simulation_metric'
  | 'simulation_diagnostic'
  | 'structural_check'
  | 'requirement_check'
  | 'rubric_item'
  | 'learner_answer';

/** Something a review finding may cite. Ids are assigned by code before the AI is called. */
export interface EvidenceItem {
  id: string;
  kind: EvidenceKind;
  label: string;
  /** The exact text shown to the learner and sent to the reviewer. */
  text: string;
  value?: number;
  unit?: string;
  scenarioId?: string;
  componentId?: string;
  /** Set for checks, and for metrics that decide a requirement. */
  status?: 'pass' | 'fail' | 'info';
}
