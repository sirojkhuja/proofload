import type { ScenarioFile } from '@proofload/challenge-schema';
import {
  hashDesign,
  type Architecture,
  type ComponentMetrics,
  type Frame,
  type Metric,
  type SimulationDiagnostic,
  type SimulationEvidence,
} from '@proofload/domain';
import { Simulation, type NodeResult, type WindowStat } from '../vendor/loadsketch/engine/index.ts';
import { ENGINE_VERSION } from './catalog.ts';
import { DesignError, prepareRun, scenarioApplies } from './prepare.ts';

const MODEL_LIMITS = [
  'This is a learning model, not a capacity plan. Compare designs with it; do not size real systems.',
  'It does not model bandwidth, CPU, memory or the content of data.',
];
const MAX_EVENTS = 40_000_000;
const SLICE_MS = 250;
/** Proofload has its own rule for these. */
const COVERED = new Set(['unreachable', 'client-no-edge']);
const STORES = new Set(['database', 'sharded_db']);

export interface RunOptions {
  onProgress?: (share: number) => void;
  signal?: AbortSignal;
}

const sum = (values: Record<string, number>): number =>
  Object.values(values).reduce((total, v) => total + v, 0);

function componentMetrics(id: string, node: NodeResult): ComponentMetrics {
  const metrics: Metric[] = [];
  // Only report what the engine measured. A missing value stays missing.
  const add = (key: Metric['key'], value: number | undefined, scale = 1): void => {
    if (value !== undefined && Number.isFinite(value)) metrics.push({ key, value: value * scale });
  };
  add('utilization', node.utilization, 100);
  add('peak_utilization', node.peakUtilization, 100);
  add('max_queue', node.maxQueue);
  add('hit_ratio', node.hitRatio, 100);
  if (node.kind === 'client') {
    // Without a finished request there is no share to report.
    const total = node.ok + node.fail;
    add('client_success_rate', total > 0 ? node.ok / total : undefined, 100);
  } else {
    add('failed_here', sum(node.origin));
  }
  return { componentId: id, name: node.label, metrics };
}

const toFrame = (w: WindowStat, scale: number): Frame => ({
  t: w.t,
  offeredRps: (w.offered * scale) / w.dt,
  okRps: (w.ok * scale) / w.dt,
  failedRps: (sum(w.fail) * scale) / w.dt,
  p95Ms: w.latency.p95,
  components: Object.fromEntries(
    Object.entries(w.nodes).map(([id, n]) => [
      id,
      { utilization: (n.util ?? 0) * 100, queue: n.queue ?? 0 },
    ]),
  ),
  connections: Object.fromEntries(
    Object.entries(w.edges).map(([id, e]) => [
      id,
      { rps: (e.calls * scale) / w.dt, failShare: e.calls > 0 ? Math.min(1, e.fail / e.calls) : 0 },
    ]),
  ),
});

/** Runs one scenario. The same design, scenario and engine version always give the same metrics. */
export async function runScenario(
  architecture: Architecture,
  file: ScenarioFile,
  { onProgress, signal }: RunOptions = {},
): Promise<SimulationEvidence> {
  if (!scenarioApplies(architecture, file)) {
    throw new DesignError([{ message: `"${file.title}" needs a ${file.onlyWith} in the design.` }]);
  }
  const { design, scenario, warnings, assumptions } = prepareRun(architecture, file);
  const startedAt = new Date();
  const clock = performance.now();
  const simulation = new Simulation(design, scenario, { maxEvents: MAX_EVENTS, tracesPerSec: 0 });

  for (let t = SLICE_MS; !simulation.done; t += SLICE_MS) {
    simulation.runUntil(t);
    onProgress?.(Math.min(1, t / simulation.endMs));
    // Hand control back so that a cancel message can arrive.
    if (signal) await new Promise((resolve) => setTimeout(resolve, 0));
    signal?.throwIfAborted();
  }

  const result = simulation.result();
  const { summary } = result;
  const scale = result.scale ?? 1;
  const designHash = await hashDesign(architecture);

  const diagnostics: SimulationDiagnostic[] = warnings.map((w) => ({
    code: w.code,
    message: w.message,
    ...(w.node ? { componentId: w.node } : {}),
  }));
  if (result.bottleneck) {
    const { why, node } = result.bottleneck;
    diagnostics.unshift({ code: 'bottleneck', message: why, componentId: node });
  }
  if (result.truncated) {
    diagnostics.unshift({
      code: 'truncated',
      message: 'The run reached its size limit and stopped early, so its numbers are incomplete.',
    });
  }

  const systemMetrics: Metric[] = [
    { key: 'success_rate', value: (1 - summary.errorRate) * 100 },
    { key: 'throughput_rps', value: summary.throughputRps },
    { key: 'retries', value: Object.values(result.edges).reduce((n, e) => n + e.retries, 0) },
  ];
  if (summary.degraded !== undefined && summary.ok > 0) {
    const complete = 1 - summary.degraded / summary.ok;
    systemMetrics.push({
      key: 'full_answer_rate',
      value: (1 - summary.errorRate) * complete * 100,
    });
  }
  const queues = Object.values(result.nodes).filter((n) => n.kind === 'queue');
  if (queues.length > 0) {
    const total = (pick: (n: NodeResult) => number | undefined) =>
      queues.reduce((n, q) => n + (pick(q) ?? 0), 0);
    const finished = total((q) => q.asyncOk);
    const all = finished + total((q) => q.asyncFail) + total((q) => q.queueDepthEnd);
    if (all > 0) systemMetrics.push({ key: 'job_finish_rate', value: (finished / all) * 100 });
    if (finished > 0) {
      systemMetrics.push({ key: 'job_delay_p95_ms', value: summary.asyncLatencyMs.p95 });
    }
  }
  if (file.faults.some((f) => f.type === 'down' && STORES.has(f.targetKind))) {
    const lost = Object.values(result.nodes).reduce((n, r) => n + (r.lostWrites ?? 0), 0);
    systemMetrics.push({ key: 'lost_writes', value: lost });
  }
  // With no successful request there is no latency to report.
  if (summary.ok > 0) {
    const { p50, p95, p99 } = summary.latencyMs;
    systemMetrics.push(
      { key: 'p50_latency_ms', value: p50 },
      { key: 'p95_latency_ms', value: p95 },
      { key: 'p99_latency_ms', value: p99 },
    );
  }

  return {
    runId: `${designHash}.${file.id}.${file.version}.${file.run.seed}`,
    designHash,
    scenarioId: file.id,
    scenarioVersion: file.version,
    engineVersion: ENGINE_VERSION,
    seed: file.run.seed,
    startedAt: startedAt.toISOString(),
    durationMs: performance.now() - clock,
    measuredSeconds: result.measuredS,
    systemMetrics,
    componentMetrics: Object.entries(result.nodes).map(([id, n]) => componentMetrics(id, n)),
    diagnostics,
    frames: simulation
      .allWindows()
      .filter((w) => w.t <= file.run.durationS)
      .map((w) => toFrame(w, scale)),
    assumptions: [
      ...assumptions,
      ...(scale > 1 ? [`Simulated at 1/${scale} size; counts are scaled back up.`] : []),
    ],
    limitations: [...file.limitations, ...MODEL_LIMITS],
  };
}

/** Settings and connections that run, but do not do what the learner probably wants. */
export function engineAdvice(
  architecture: Architecture,
  file: ScenarioFile,
): { message: string; componentId?: string }[] {
  try {
    const { warnings } = prepareRun(architecture, { ...file, overrides: [], faults: [] });
    return warnings
      .filter((w) => !COVERED.has(w.code))
      .map((w) => ({ message: w.message, ...(w.node ? { componentId: w.node } : {}) }));
  } catch (error) {
    // The engine-valid rule reports this.
    if (error instanceof DesignError) return [];
    throw error;
  }
}

/** Problems the engine finds without running anything. */
export function checkWithEngine(
  architecture: Architecture,
  file: ScenarioFile,
): DesignError['issues'] {
  try {
    prepareRun(architecture, { ...file, overrides: [], faults: [] });
    return [];
  } catch (error) {
    if (error instanceof DesignError) return error.issues;
    throw error;
  }
}
