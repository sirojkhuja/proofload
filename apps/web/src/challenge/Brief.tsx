import { Fragment } from 'react';
import { METRICS, formatMetric } from '@proofload/domain';
import { Link } from '../app/App.tsx';
import { lessons } from '../app/lessons.ts';
import { useWorkspace } from './workspace.ts';

export function Brief() {
  const { challenge, scenarios } = useWorkspace((w) => w.pack);
  const prediction = useWorkspace((w) => w.prediction);
  const predict = useWorkspace((w) => w.predict);
  const setStep = useWorkspace((w) => w.setStep);
  const titleOf = (id: string) => scenarios.find((s) => s.id === id)?.title ?? id;

  const related = lessons.filter((l) => l.challenges.includes(challenge.id));

  return (
    <>
      <h2>The problem</h2>
      {challenge.brief.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <h3>It must</h3>
      <ul>
        {challenge.requirements.functional.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <h3>Targets</h3>
      <ul className="targets">
        {challenge.requirements.nonFunctional.map((r) => (
          <li key={r.id}>
            <strong>{r.label}</strong>
            <span>
              {METRICS[r.metric].label}: {r.operator === 'lte' ? 'at most' : 'at least'}{' '}
              {formatMetric({ key: r.metric, value: r.value })}
            </span>
            <span className="small">Tested in: {r.scenarios.map(titleOf).join(', ')}</span>
          </li>
        ))}
        <li>
          <strong>The design stays simple</strong>
          <span>At most {challenge.requirements.budgetPoints} complexity points</span>
        </li>
      </ul>
      <h3>Traffic</h3>
      <p>{challenge.traffic.description}</p>

      <fieldset className="choices">
        <legend>Before you start: {challenge.prediction.prompt}</legend>
        {challenge.prediction.options.map((o) => (
          <label key={o.id} className="check">
            <input
              type="radio"
              name="prediction"
              checked={prediction === o.id}
              onChange={() => predict(o.id)}
            />
            {o.label}
          </label>
        ))}
      </fieldset>
      <button type="button" className="primary" onClick={() => setStep('test')}>
        Test the starting design
      </button>

      {related.length > 0 && (
        <p>
          New to this topic? Read{' '}
          {related.map((l, i) => (
            <Fragment key={l.id}>
              {i > 0 && ' or '}
              <Link to={`lessons/${l.id}/`}>{l.title}</Link>
            </Fragment>
          ))}
          .
        </p>
      )}

      <details>
        <summary>Assumptions</summary>
        <ul>
          {challenge.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>
      <details>
        <summary>What you can ignore</summary>
        <ul>
          {challenge.outOfScope.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>
      <details>
        <summary>What you will learn</summary>
        <ul>
          {challenge.learningObjectives.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>
    </>
  );
}
