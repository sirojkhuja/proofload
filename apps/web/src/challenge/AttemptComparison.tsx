import { useState } from 'react';
import type { ChallengePackage } from '@proofload/challenge-schema';
import { designCost, type RequirementResult } from '@proofload/evaluator';
import type { Attempt } from '@proofload/persistence';
import { current, showMetric, t } from '../app/language.ts';

function engineVersions(attempt: Attempt) {
  return [...new Set(attempt.runs.map((run) => run.engineVersion))].toSorted().join(', ');
}

function measurement(result?: RequirementResult) {
  if (!result) return t('Not in this attempt');
  if (result.status === 'not_applicable') return t('Not needed');
  if (result.actual === undefined) return t('Nothing measured');
  const value = showMetric({ key: result.target.metric, value: result.actual });
  return result.status === 'fail' ? t('{value} (missed)', { value }) : value;
}

/** Saved results keep the label from their own language, so prefer the one in the challenge. */
export const requirementLabel = (pack: ChallengePackage, result: RequirementResult): string =>
  pack.challenge.requirements.nonFunctional.find((r) => r.id === result.requirementId)?.label ??
  result.label;

function requirements(first: Attempt, second: Attempt) {
  const byRequirement = new Map<string, [RequirementResult?, RequirementResult?]>();
  for (const [column, attempt] of [first, second].entries()) {
    for (const result of attempt.outcome.requirements) {
      const key = JSON.stringify([result.scenarioId, result.requirementId, result.target.metric]);
      const row = byRequirement.get(key) ?? [];
      row[column] = result;
      byRequirement.set(key, row);
    }
  }
  return byRequirement;
}

export function AttemptComparison({
  attempts,
  pack,
}: {
  attempts: Attempt[];
  pack: ChallengePackage;
}) {
  const [firstId, setFirstId] = useState('');
  const [secondId, setSecondId] = useState('');
  const first = attempts.find((attempt) => attempt.id === firstId) ?? attempts[0];
  const second =
    attempts.find((attempt) => attempt.id === secondId && attempt !== first) ??
    attempts.find((attempt) => attempt !== first);
  if (!first || !second) return null;

  const firstEngine = engineVersions(first);
  const secondEngine = engineVersions(second);
  const otherChallenge = first.challengeVersion !== second.challengeVersion;
  const otherEngine = !!firstEngine && !!secondEngine && firstEngine !== secondEngine;
  const points = (attempt: Attempt) =>
    attempt.complexityPoints ??
    (attempt.challengeVersion === pack.challenge.version
      ? designCost(pack.challenge, attempt.document.design)
      : t('Not recorded'));
  const options = (other: Attempt) =>
    attempts.map((attempt, index) => (
      <option key={attempt.id} value={attempt.id} disabled={attempt === other}>
        {t('Attempt {n}', { n: attempts.length - index })} ·{' '}
        {new Date(attempt.createdAt).toLocaleString(current.info.locale)}
      </option>
    ));

  return (
    <details>
      <summary>{t('Compare attempts')}</summary>
      <div className="button-row">
        <label className="field">
          {t('First attempt')}
          <select value={first.id} onChange={(event) => setFirstId(event.currentTarget.value)}>
            {options(second)}
          </select>
        </label>
        <label className="field">
          {t('Second attempt')}
          <select value={second.id} onChange={(event) => setSecondId(event.currentTarget.value)}>
            {options(first)}
          </select>
        </label>
      </div>
      {(otherChallenge || otherEngine) && (
        <p className="notice">
          {otherChallenge && otherEngine
            ? t('These attempts used different challenge and engine versions.')
            : otherChallenge
              ? t('These attempts used different challenge versions.')
              : t('These attempts used different engine versions.')}
        </p>
      )}
      <table>
        <caption>{t('Saved attempt results')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('Result')}</th>
            <th scope="col">{t('First attempt')}</th>
            <th scope="col">{t('Second attempt')}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t('Verdict')}</th>
            <td>{first.outcome.passed ? t('Passed') : t('Targets missed')}</td>
            <td>{second.outcome.passed ? t('Passed') : t('Targets missed')}</td>
          </tr>
          <tr>
            <th scope="row">{t('Complexity points')}</th>
            <td>{points(first)}</td>
            <td>{points(second)}</td>
          </tr>
          <tr>
            <th scope="row">{t('Challenge version')}</th>
            <td>{first.challengeVersion}</td>
            <td>{second.challengeVersion}</td>
          </tr>
          <tr>
            <th scope="row">{t('Engine version')}</th>
            <td>{firstEngine || t('Not recorded')}</td>
            <td>{secondEngine || t('Not recorded')}</td>
          </tr>
          {[...requirements(first, second)].map(([key, [left, right]]) => {
            const result = left ?? right!;
            const scenario = pack.scenarios.find((item) => item.id === result.scenarioId);
            return (
              <tr key={key}>
                <th scope="row">
                  {requirementLabel(pack, result)}{' '}
                  <span className="small">{scenario?.title ?? result.scenarioId}</span>
                </th>
                <td>{measurement(left)}</td>
                <td>{measurement(right)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}
