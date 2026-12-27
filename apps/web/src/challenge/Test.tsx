import { useEffect, useState } from 'react';
import {
  METRICS,
  componentName,
  formatMetric,
  type Frame,
  type SimulationEvidence,
} from '@proofload/domain';
import type { RequirementResult } from '@proofload/evaluator';
import { StatusIcon } from '../ui/icons.tsx';
import { AttemptComparison } from './AttemptComparison.tsx';
import { isStale, useWorkspace } from './workspace.ts';

const iconFor = (s: RequirementResult['status']) => (s === 'pass' || s === 'fail' ? s : 'none');

/** The first numbers to look at when a design has no targets. */
const HEADLINES: ReadonlySet<string> = new Set([
  'success_rate',
  'full_answer_rate',
  'p50_latency_ms',
  'p95_latency_ms',
  'job_finish_rate',
  'job_delay_p95_ms',
  'lost_writes',
]);

export function Test() {
  const pack = useWorkspace((w) => w.pack);
  const result = useWorkspace((w) => w.result);
  const setStep = useWorkspace((w) => w.setStep);
  const stale = useWorkspace(isStale);
  return (
    <>
      <h2>Test your design</h2>
      <RunControls />
      {result ? (
        <>
          <Verdict />
          {stale && (
            <p className="notice">These results are for an earlier version of your design.</p>
          )}
          {pack.scenarios.map((s) => (
            <ScenarioResult key={s.id} id={s.id} />
          ))}
          <button type="button" className="primary" onClick={() => setStep('explain')}>
            Explain your design
          </button>
          <RunDetails runs={result.runs} />
        </>
      ) : (
        <ul className="scenarios">
          {pack.scenarios.map((s) => (
            <li key={s.id}>
              <strong>{s.title}</strong>
              <p>{s.question}</p>
            </li>
          ))}
        </ul>
      )}
      <Attempts />
    </>
  );
}

export function RunControls() {
  const running = useWorkspace((w) => w.running);
  const error = useWorkspace((w) => w.runError);
  const again = useWorkspace((w) => !!w.result);
  const run = useWorkspace((w) => w.run);
  const cancel = useWorkspace((w) => w.cancel);
  return (
    <>
      {running ? (
        <div className="running">
          <label htmlFor="run-progress">Running the tests…</label>
          <progress id="run-progress" value={running.share} max={1} />
          <button type="button" onClick={cancel}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="primary" onClick={() => void run()}>
          {again ? 'Run the tests again' : 'Run the tests'}
        </button>
      )}
      <p role="alert" className="error">
        {error}
      </p>
    </>
  );
}

export function Verdict() {
  const outcome = useWorkspace((w) => w.result?.outcome);
  const rules = useWorkspace((w) => w.result?.rules);
  if (!outcome || !rules) return null;
  const failed = outcome.requirements.filter((r) => r.status === 'fail').length;
  const blocked = rules.filter((r) => r.status === 'fail');
  return (
    <div className={outcome.passed ? 'verdict-box passed' : 'verdict-box failed'} role="status">
      <strong>
        {outcome.passed
          ? 'Your design meets every target'
          : 'Your design does not meet every target yet'}
      </strong>
      {failed > 0 && (
        <span>
          {failed} of {outcome.requirements.filter((r) => r.status !== 'not_applicable').length}{' '}
          measurements missed.
        </span>
      )}
      {blocked.map((r) => (
        <span key={r.ruleId}>{r.message}</span>
      ))}
    </div>
  );
}

export function ScenarioResult({ id }: { id: string }) {
  const scenario = useWorkspace((w) => w.pack.scenarios.find((s) => s.id === id)!);
  const run = useWorkspace((w) => w.result?.runs.find((r) => r.scenarioId === id));
  const requirements = useWorkspace((w) => w.result?.outcome.requirements);
  const design = useWorkspace((w) => w.document.design);
  const playback = useWorkspace((w) => w.playback);
  const setPlayback = useWorkspace((w) => w.setPlayback);
  const stale = useWorkspace(isStale);
  const free = useWorkspace((w) => !!w.traffic);
  const first = useWorkspace((w) => w.pack.scenarios[0].id === id);
  const mine = requirements?.filter((r) => r.scenarioId === id) ?? [];
  if (!run) {
    return (
      <section className="scenario">
        <h3>{scenario.title}</h3>
        <p className="small">Not needed: your design has no {scenario.onlyWith}.</p>
      </section>
    );
  }
  const reason = run.diagnostics.find((d) => d.code === 'bottleneck');
  const success = run.systemMetrics.find((m) => m.key === 'success_rate')?.value ?? 100;
  // Without targets, explain the weakest point whenever some users were turned away.
  const failed = free ? success < 99.9 : mine.some((r) => r.status === 'fail');
  // Advice about the diagram is the same in every test, so show it once.
  const advice = free && first ? run.diagnostics.filter((d) => d.code !== 'bottleneck') : [];
  const showing = playback?.scenarioId === id;
  return (
    <section className={showing ? 'scenario showing' : 'scenario'}>
      <h3>{scenario.title}</h3>
      {free && (
        <dl className="numbers">
          {run.systemMetrics
            .filter((m) => HEADLINES.has(m.key))
            .map((m) => (
              <div key={m.key}>
                <dt>{METRICS[m.key].label}</dt>
                <dd>{formatMetric(m)}</dd>
              </div>
            ))}
        </dl>
      )}
      <ul className="checks">
        {mine.map((r) => (
          <li key={r.requirementId} className="row">
            <StatusIcon status={iconFor(r.status)} />
            <span>
              {METRICS[r.target.metric].label}:{' '}
              <strong>
                {r.actual === undefined
                  ? 'nothing to measure'
                  : formatMetric({ key: r.target.metric, value: r.actual })}
              </strong>{' '}
              <span className="small">
                (target: {r.target.operator === 'lte' ? 'at most' : 'at least'}{' '}
                {formatMetric({ key: r.target.metric, value: r.target.value })})
              </span>
            </span>
          </li>
        ))}
      </ul>
      {failed && reason && <p>{reason.message}</p>}
      {advice.map((d) => (
        <p key={d.message} className="small">
          {d.message}
        </p>
      ))}
      {!stale && !showing && (
        <button
          type="button"
          onClick={() => setPlayback({ scenarioId: id, frame: run.frames.length - 1 })}
          disabled={run.frames.length === 0}
        >
          Show on the diagram
        </button>
      )}
      <details>
        <summary>All measurements</summary>
        <table>
          <caption className="visually-hidden">Measurements for {scenario.title}</caption>
          <tbody>
            {run.systemMetrics.map((m) => (
              <tr key={m.key}>
                <th scope="row">
                  {METRICS[m.key].label}
                  <span className="small">{METRICS[m.key].definition}</span>
                </th>
                <td>{formatMetric(m)}</td>
              </tr>
            ))}
            {run.componentMetrics.flatMap((c) =>
              c.metrics.map((m) => {
                const node = design.nodes.find((n) => n.id === c.componentId);
                return (
                  <tr key={`${c.componentId}-${m.key}`}>
                    <th scope="row">
                      {node ? componentName(node) : c.name}, {METRICS[m.key].label.toLowerCase()}
                      <span className="small">{METRICS[m.key].definition}</span>
                    </th>
                    <td>{formatMetric(m)}</td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
        <ul className="small">
          {[...run.assumptions, ...run.limitations].map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

export function RunDetails({ runs }: { runs: SimulationEvidence[] }) {
  const [first] = runs;
  if (!first) return null;
  return (
    <details className="small">
      <summary>How to reproduce this result</summary>
      <p>
        Engine {first.engineVersion}. Design {first.designHash}. Seeds and scenario versions:{' '}
        {runs.map((r) => `${r.scenarioId} ${r.scenarioVersion} (seed ${r.seed})`).join(', ')}.
      </p>
    </details>
  );
}

function Attempts() {
  const attempts = useWorkspace((w) => w.attempts);
  const replace = useWorkspace((w) => w.replaceDesign);
  const pack = useWorkspace((w) => w.pack);
  if (attempts.length < 2) return null;
  const main = pack.challenge.requirements.nonFunctional.filter((r) => r.metric === 'success_rate');
  return (
    <section>
      <h3>Your attempts</h3>
      <ol className="attempts" reversed>
        {attempts.slice(0, 8).map((a) => (
          <li key={a.id}>
            <div className="row">
              <StatusIcon status={a.outcome.passed ? 'pass' : 'fail'} />
              <span>
                {new Date(a.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                <span className="small">
                  {' '}
                  Success:{' '}
                  {a.outcome.requirements
                    .filter(
                      (r) => main.some((m) => m.id === r.requirementId) && r.actual !== undefined,
                    )
                    .map((r) => {
                      const title = pack.scenarios
                        .find((s) => s.id === r.scenarioId)
                        ?.title.toLowerCase();
                      return `${title} ${formatMetric({ key: 'success_rate', value: r.actual! })}`;
                    })
                    .join(', ')}
                </span>
              </span>
              <button type="button" className="link" onClick={() => replace(a.document.design)}>
                Restore
              </button>
            </div>
          </li>
        ))}
      </ol>
      <AttemptComparison attempts={attempts} pack={pack} />
    </section>
  );
}

const W = 600;
const H = 64;

/** Moves through the run second by second. The diagram shows the same moment. */
export function Playback() {
  const playback = useWorkspace((w) => w.playback);
  const run = useWorkspace((w) =>
    w.result?.runs.find((r) => r.scenarioId === w.playback?.scenarioId),
  );
  const title = useWorkspace(
    (w) => w.pack.scenarios.find((s) => s.id === w.playback?.scenarioId)?.title,
  );
  const setPlayback = useWorkspace((w) => w.setPlayback);
  const [playing, setPlaying] = useState(false);
  const last = (run?.frames.length ?? 1) - 1;
  const frame = playback?.frame ?? 0;

  useEffect(() => {
    if (!playing || !playback) return;
    if (frame >= last) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setPlayback({ ...playback, frame: frame + 1 }), 300);
    return () => clearTimeout(timer);
  }, [playing, playback, frame, last, setPlayback]);

  if (!playback || !run || run.frames.length === 0) return null;
  const { frames } = run;
  const now = frames[Math.min(frame, last)];
  const top = Math.max(...frames.map((f) => f.offeredRps), 1) * 1.1;
  const x = (i: number) => (last === 0 ? 0 : (i / last) * W);
  const line = (value: (f: Frame) => number) =>
    frames
      .map((f, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${(H - (value(f) / top) * H).toFixed(1)}`)
      .join('');
  const rate = (n: number) => Math.round(n).toLocaleString('en-US');
  return (
    <div className="playback">
      <div className="playback-text">
        <strong>{title}</strong>
        <span>
          Second {Math.round(now.t)}: {rate(now.offeredRps)} requests sent, {rate(now.okRps)}{' '}
          succeeded
          {now.failedRps >= 1 && <b className="bad">, {rate(now.failedRps)} failed</b>}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <path className="area" d={`${line((f) => f.okRps)}L${W} ${H}L0 ${H}Z`} />
        <path className="failed-line" d={line((f) => f.failedRps)} />
        <path className="now" d={`M${x(frame)} 0V${H}`} />
      </svg>
      <div className="playback-controls">
        <button
          type="button"
          onClick={() => {
            if (!playing && frame >= last) setPlayback({ ...playback, frame: 0 });
            setPlaying(!playing);
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <input
          type="range"
          aria-label="Second of the test"
          min={0}
          max={last}
          value={frame}
          onChange={(e) => {
            setPlaying(false);
            setPlayback({ ...playback, frame: Number(e.target.value) });
          }}
        />
      </div>
    </div>
  );
}
