import { Fragment } from 'react';
import { METRICS, type MetricKey } from '@proofload/domain';
import { Link } from '../app/App.tsx';
import { plural, showMetric, t } from '../app/language.ts';
import { lessons } from '../app/lessons.ts';
import { useWorkspace } from './workspace.ts';

/** Such as "at most 200 ms". */
export function limit(operator: 'lte' | 'gte', key: MetricKey, amount: number): string {
  const value = showMetric({ key, value: amount });
  return operator === 'lte' ? t('at most {value}', { value }) : t('at least {value}', { value });
}

export function Brief() {
  const { challenge, scenarios } = useWorkspace((w) => w.pack);
  const prediction = useWorkspace((w) => w.prediction);
  const predict = useWorkspace((w) => w.predict);
  const setStep = useWorkspace((w) => w.setStep);
  const titleOf = (id: string) => scenarios.find((s) => s.id === id)?.title ?? id;

  const related = lessons.filter((l) => l.challenges.includes(challenge.id));

  return (
    <>
      <h2>{t('The problem')}</h2>
      {challenge.brief.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <h3>{t('It must')}</h3>
      <ul>
        {challenge.requirements.functional.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <h3>{t('Targets')}</h3>
      <ul className="targets">
        {challenge.requirements.nonFunctional.map((r) => (
          <li key={r.id}>
            <strong>{r.label}</strong>
            <span>
              {t(METRICS[r.metric].label)}: {limit(r.operator, r.metric, r.value)}
            </span>
            <span className="small">
              {t('Tested in: {scenarios}', { scenarios: r.scenarios.map(titleOf).join(', ') })}
            </span>
          </li>
        ))}
        <li>
          <strong>{t('The design stays simple')}</strong>
          <span>
            {plural(
              challenge.requirements.budgetPoints,
              'At most {n} complexity point',
              'At most {n} complexity points',
            )}
          </span>
        </li>
      </ul>
      <h3>{t('Traffic')}</h3>
      <p>{challenge.traffic.description}</p>

      <fieldset className="choices">
        <legend>
          {t('Before you start: {question}', { question: challenge.prediction.prompt })}
        </legend>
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
        {t('Test the starting design')}
      </button>

      {related.length > 0 && (
        <p>
          {t('New to this topic? Read:')}{' '}
          {related.map((l, i) => (
            <Fragment key={l.id}>
              {i > 0 && ', '}
              <Link to={`lessons/${l.id}/`}>{t(l.title)}</Link>
            </Fragment>
          ))}
          .
        </p>
      )}

      <details>
        <summary>{t('Assumptions')}</summary>
        <ul>
          {challenge.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>
      <details>
        <summary>{t('What you can ignore')}</summary>
        <ul>
          {challenge.outOfScope.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>
      <details>
        <summary>{t('What you will learn')}</summary>
        <ul>
          {challenge.learningObjectives.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </details>
    </>
  );
}
