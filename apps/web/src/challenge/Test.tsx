import { useEffect, useState } from 'react';
import { trafficScenarios, type ChallengePackage } from '@proofload/challenge-schema';
import { METRICS, type Frame, type SimulationEvidence } from '@proofload/domain';
import type { RequirementResult } from '@proofload/evaluator';
import type { Attempt } from '@proofload/persistence';
import { message, nameOf, number, showMetric, t } from '../app/language.ts';
import { StatusIcon } from '../ui/icons.tsx';
import { AttemptComparison, HEADLINES, attemptName } from './AttemptComparison.tsx';
import { limit } from './Brief.tsx';
import { isStale, useWorkspace } from './workspace.ts';

const iconFor = (s: RequirementResult['status']) => (s === 'pass' || s === 'fail' ? s : 'none');

export function Test() {
  const pack = useWorkspace((w) => w.pack);
  const result = useWorkspace((w) => w.result);
  const setStep = useWorkspace((w) => w.setStep);
  const stale = useWorkspace(isStale);
  return (
    <>
      <h2>{t('Test your design')}</h2>
      <RunControls />
      {result ? (
        <>
          <Verdict />
          {stale && (
            <p className="notice">
              {t('These results are for an earlier version of your design.')}
            </p>
          )}
          {pack.scenarios.map((s) => (
            <ScenarioResult key={s.id} id={s.id} />
          ))}
          <button type="button" className="primary" onClick={() => setStep('explain')}>
            {t('Explain your design')}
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
          <label htmlFor="run-progress">{t('Running the tests…')}</label>
          <progress id="run-progress" value={running.share} max={1} />
          <button type="button" onClick={cancel}>
            {t('Cancel')}
          </button>
        </div>
      ) : (
        <button type="button" className="primary" onClick={() => void run()}>
          {again ? t('Run the tests again') : t('Run the tests')}
        </button>
      )}
      <p role="alert" className="error">
        {error && message(error)}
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
          ? t('Your design meets every target')
          : t('Your design does not meet every target yet')}
      </strong>
      {failed > 0 && (
        <span>
          {t('{n} of {total} measurements missed.', {
            n: failed,
            total: outcome.requirements.filter((r) => r.status !== 'not_applicable').length,
          })}
        </span>
      )}
      {blocked.map((r) => (
        <span key={r.ruleId}>{message(r.message)}</span>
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
  const mine =
    requirements?.filter((r) => r.scenarioId === id && r.status !== 'not_applicable') ?? [];
  if (!run) {
    return (
      <section className="scenario">
        <h3>{message(scenario.title)}</h3>
        <p className="small">
          {scenario.onlyWith === 'cache'
            ? t('Not needed: your design has no cache.')
            : t('Not needed: your design does not have the component that this test is about.')}
        </p>
      </section>
    );
  }
  const reason = run.diagnostics.find((d) => d.code === 'bottleneck');
  const success = run.systemMetrics.find((m) => m.key === 'success_rate')?.value ?? 100;
  // Without targets, explain the weakest point whenever some users were turned away.
  const failed = free ? success < 99.9 : mine.some((r) => r.status === 'fail');
  const showing = playback?.scenarioId === id;
  return (
    <section className={showing ? 'scenario showing' : 'scenario'}>
      <h3>{message(scenario.title)}</h3>
      {free && (
        <dl className="numbers">
          {run.systemMetrics
            .filter((m) => HEADLINES.has(m.key))
            .map((m) => (
              <div key={m.key}>
                <dt>{t(METRICS[m.key].label)}</dt>
                <dd>{showMetric(m)}</dd>
              </div>
            ))}
        </dl>
      )}
      <ul className="checks">
        {mine.map((r) => (
          <li key={r.requirementId} className="row">
            <StatusIcon status={iconFor(r.status)} />
            <span>
              {t(METRICS[r.target.metric].label)}:{' '}
              <strong>
                {r.actual === undefined
                  ? t('nothing to measure')
                  : showMetric({ key: r.target.metric, value: r.actual })}
              </strong>{' '}
              <span className="small">
                {t('(target: {limit})', {
                  limit: limit(r.target.operator, r.target.metric, r.target.value),
                })}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {failed && reason && <p>{message(reason.message)}</p>}
      {!stale && !showing && (
        <button
          type="button"
          onClick={() => setPlayback({ scenarioId: id, frame: run.frames.length - 1 })}
          disabled={run.frames.length === 0}
        >
          {t('Show on the diagram')}
        </button>
      )}
      <details>
        <summary>{t('All measurements')}</summary>
        <table>
          <caption className="visually-hidden">
            {t('Measurements for {scenario}', { scenario: message(scenario.title) })}
          </caption>
          <tbody>
            {run.systemMetrics.map((m) => (
              <tr key={m.key}>
                <th scope="row">
                  {t(METRICS[m.key].label)}
                  <span className="small">{t(METRICS[m.key].definition)}</span>
                </th>
                <td>{showMetric(m)}</td>
              </tr>
            ))}
            {run.componentMetrics.flatMap((c) =>
              c.metrics.map((m) => {
                const node = design.nodes.find((n) => n.id === c.componentId);
                return (
                  <tr key={`${c.componentId}-${m.key}`}>
                    <th scope="row">
                      {node ? nameOf(node) : t(c.name)},{' '}
                      {t(METRICS[m.key].label).toLocaleLowerCase()}
                      <span className="small">{t(METRICS[m.key].definition)}</span>
                    </th>
                    <td>{showMetric(m)}</td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
        <ul className="small">
          {[...run.assumptions, ...run.limitations].map((l) => (
            <li key={l}>{message(l)}</li>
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
      <summary>{t('How to reproduce this result')}</summary>
      <p>
        {t('Engine {engine}. Design {design}. Scenario versions and seeds: {scenarios}.', {
          engine: first.engineVersion,
          design: first.designHash,
          scenarios: runs.map((r) => `${r.scenarioId} ${r.scenarioVersion} (${r.seed})`).join(', '),
        })}
      </p>
    </details>
  );
}

/** The share of successful requests in each test, in one line. */
function successOf(attempt: Attempt, pack: ChallengePackage): string {
  const show = (title: string, value: number) =>
    `${title} ${showMetric({ key: 'success_rate', value })}`;
  if (attempt.traffic) {
    const scenarios = trafficScenarios(attempt.traffic, attempt.document.design);
    return attempt.runs
      .flatMap((run) => {
        const title = scenarios.find((s) => s.id === run.scenarioId)?.title;
        const success = run.systemMetrics.find((m) => m.key === 'success_rate');
        return title && success ? show(message(title), success.value) : [];
      })
      .join(', ');
  }
  const main = pack.challenge.requirements.nonFunctional.filter((r) => r.metric === 'success_rate');
  return attempt.outcome.requirements
    .flatMap((r) => {
      if (r.actual === undefined || !main.some((m) => m.id === r.requirementId)) return [];
      const title = pack.scenarios.find((s) => s.id === r.scenarioId)?.title ?? r.scenarioId;
      return show(title.toLocaleLowerCase(), r.actual);
    })
    .join(', ');
}

export function Attempts() {
  const attempts = useWorkspace((w) => w.attempts);
  const restore = useWorkspace((w) => w.restore);
  const pack = useWorkspace((w) => w.pack);
  if (attempts.length < 2) return null;
  return (
    <section>
      <h3>{t('Your attempts')}</h3>
      <ol className="attempts" reversed>
        {attempts.slice(0, 8).map((a, i) => (
          <li key={a.id}>
            <div className="row">
              {!a.traffic && <StatusIcon status={a.outcome.passed ? 'pass' : 'fail'} />}
              <span>
                {attemptName(attempts, i)}
                <span className="small">
                  {' '}
                  {t('Success:')} {successOf(a, pack)}
                </span>
              </span>
              <button type="button" className="link" onClick={() => restore(a)}>
                {t('Restore')}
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
  const rate = (n: number) => number(n, 0);
  return (
    <div className="playback">
      <div className="playback-text">
        <strong>{title && message(title)}</strong>
        <span>
          {t('Second {second}: {sent} requests sent, {ok} succeeded', {
            second: Math.round(now.t),
            sent: rate(now.offeredRps),
            ok: rate(now.okRps),
          })}
          {now.failedRps >= 1 && (
            <b className="bad">, {t('{n} failed', { n: rate(now.failedRps) })}</b>
          )}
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
          {playing ? t('Pause') : t('Play')}
        </button>
        <input
          type="range"
          aria-label={t('Second of the test')}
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
