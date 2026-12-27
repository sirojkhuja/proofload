import type { ScenarioFile } from '@proofload/challenge-schema';
import type { Architecture, SimulationEvidence } from '@proofload/domain';
import { message as translate, t } from '../app/language.ts';
import type { SimulateReply, SimulateRequest } from './simulate.worker.ts';

const TIMEOUT_MS = 60_000;

function simulate(
  design: Architecture,
  scenario: ScenarioFile,
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<SimulationEvidence> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./simulate.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      settle();
    };
    const fail = (message: string) => finish(() => reject(new Error(message)));
    const cancel = () => finish(() => reject(new DOMException('Cancelled', 'AbortError')));
    const timer = setTimeout(
      () =>
        fail(
          t('"{scenario}" took longer than a minute, so it was stopped.', {
            scenario: translate(scenario.title),
          }),
        ),
      TIMEOUT_MS,
    );
    signal.addEventListener('abort', cancel);
    worker.onerror = () => fail(t('The simulator could not start. Reload the page and try again.'));
    worker.onmessage = ({ data }: MessageEvent<SimulateReply>) => {
      if (data.type === 'progress') onProgress(data.share);
      else if (data.type === 'done') finish(() => resolve(data.run));
      else fail(data.message);
    };
    worker.postMessage({ design, scenario } satisfies SimulateRequest);
  });
}

/** Runs scenarios side by side, each in its own worker, so the page stays responsive. */
export async function simulateAll(
  design: Architecture,
  scenarios: ScenarioFile[],
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<SimulationEvidence[]> {
  const shares = scenarios.map(() => 0);
  const queue = scenarios.map((scenario, i) => ({ scenario, i }));
  const runs: SimulationEvidence[] = [];
  const size = Math.max(1, Math.min(scenarios.length, (navigator.hardwareConcurrency || 4) - 1));
  // If one scenario fails, stop the others too.
  const group = new AbortController();
  const all = AbortSignal.any([signal, group.signal]);
  try {
    await Promise.all(
      Array.from({ length: size }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          const { scenario, i } = next;
          runs[i] = await simulate(
            design,
            scenario,
            (share) => {
              shares[i] = share;
              onProgress(shares.reduce((a, b) => a + b, 0) / shares.length);
            },
            all,
          );
        }
      }),
    );
  } finally {
    group.abort();
  }
  return runs;
}
