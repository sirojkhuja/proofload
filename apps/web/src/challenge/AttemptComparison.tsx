import { useState } from 'react';
import type { ChallengePackage } from '@proofload/challenge-schema';
import { formatMetric } from '@proofload/domain';
import { designCost, type RequirementResult } from '@proofload/evaluator';
import type { Attempt } from '@proofload/persistence';

function engineVersions(attempt: Attempt) {
  return [...new Set(attempt.runs.map((run) => run.engineVersion))].toSorted().join(', ');
}

function measurement(result?: RequirementResult) {
  if (!result) return 'Not in this attempt';
  if (result.status === 'not_applicable') return 'Not needed';
  if (result.actual === undefined) return 'Nothing measured';
  const value = formatMetric({ key: result.target.metric, value: result.actual });
  return result.status === 'fail' ? `${value} (missed)` : value;
}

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
  const versionDifferences = [
    first.challengeVersion !== second.challengeVersion && 'challenge',
    firstEngine && secondEngine && firstEngine !== secondEngine && 'engine',
  ].filter(Boolean);
  const points = (attempt: Attempt) =>
    attempt.complexityPoints ??
    (attempt.challengeVersion === pack.challenge.version
      ? designCost(pack.challenge, attempt.document.design)
      : 'Not recorded');
  const options = (other: Attempt) =>
    attempts.map((attempt, index) => (
      <option key={attempt.id} value={attempt.id} disabled={attempt === other}>
        Attempt {attempts.length - index} · {new Date(attempt.createdAt).toLocaleString()}
      </option>
    ));

  return (
    <details>
      <summary>Compare attempts</summary>
      <div className="button-row">
        <label className="field">
          First attempt
          <select value={first.id} onChange={(event) => setFirstId(event.currentTarget.value)}>
            {options(second)}
          </select>
        </label>
        <label className="field">
          Second attempt
          <select value={second.id} onChange={(event) => setSecondId(event.currentTarget.value)}>
            {options(first)}
          </select>
        </label>
      </div>
      {versionDifferences.length > 0 && (
        <p className="notice">
          These attempts used different {versionDifferences.join(' and ')} versions.
        </p>
      )}
      <table>
        <caption>Saved attempt results</caption>
        <thead>
          <tr>
            <th scope="col">Result</th>
            <th scope="col">First attempt</th>
            <th scope="col">Second attempt</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Verdict</th>
            <td>{first.outcome.passed ? 'Passed' : 'Targets missed'}</td>
            <td>{second.outcome.passed ? 'Passed' : 'Targets missed'}</td>
          </tr>
          <tr>
            <th scope="row">Complexity points</th>
            <td>{points(first)}</td>
            <td>{points(second)}</td>
          </tr>
          <tr>
            <th scope="row">Challenge version</th>
            <td>{first.challengeVersion}</td>
            <td>{second.challengeVersion}</td>
          </tr>
          <tr>
            <th scope="row">Engine version</th>
            <td>{firstEngine || 'Not recorded'}</td>
            <td>{secondEngine || 'Not recorded'}</td>
          </tr>
          {[...requirements(first, second)].map(([key, [left, right]]) => {
            const result = left ?? right!;
            const scenario = pack.scenarios.find((item) => item.id === result.scenarioId);
            return (
              <tr key={key}>
                <th scope="row">
                  {result.label}{' '}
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
