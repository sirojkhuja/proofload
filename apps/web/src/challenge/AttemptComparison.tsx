import { useState } from 'react';
import { trafficScenarios, type ChallengePackage, type Traffic } from '@proofload/challenge-schema';
import { METRICS } from '@proofload/domain';
import { designCost, type RequirementResult } from '@proofload/evaluator';
import { attemptNumber, type Attempt } from '@proofload/persistence';
import { current, message, nameOf, number, showMetric, t } from '../app/language.ts';
import { FAILURES, FIELDS } from '../playground/traffic.ts';

/** The first numbers to look at when a design has no targets. */
export const HEADLINES: ReadonlySet<string> = new Set([
  'success_rate',
  'full_answer_rate',
  'p50_latency_ms',
  'p95_latency_ms',
  'job_finish_rate',
  'job_delay_p95_ms',
  'lost_writes',
]);

/** One name for an attempt everywhere, such as "Attempt 3 · 27/12/2026, 10:15". */
export function attemptName(attempts: Attempt[], index: number): string {
  const when = new Date(attempts[index].createdAt).toLocaleString(current.info.locale, {
    // Chrome does not know the names of months in every language.
    dateStyle: 'short',
    timeStyle: 'short',
  });
  return `${t('Attempt {n}', { n: attemptNumber(attempts, index) })} · ${when}`;
}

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

interface Row {
  key: string;
  label: string;
  /** The test that a measurement comes from. */
  test?: string;
  cells: [string | number, string | number];
}

/** Playground attempts have no targets, so this compares the main measurements of each test. */
function measurements(first: Attempt, second: Attempt): Row[] {
  const rows = new Map<string, Row>();
  for (const [column, attempt] of [first, second].entries()) {
    const scenarios = trafficScenarios(attempt.traffic!, attempt.document.design);
    for (const run of attempt.runs) {
      // The title names the broken component, so different failures get different rows.
      const title = scenarios.find((s) => s.id === run.scenarioId)?.title ?? run.scenarioId;
      for (const metric of run.systemMetrics.filter((m) => HEADLINES.has(m.key))) {
        const key = JSON.stringify([title, metric.key]);
        const row = rows.get(key) ?? {
          key,
          label: t(METRICS[metric.key].label),
          test: message(title),
          cells: [t('Not in this attempt'), t('Not in this attempt')],
        };
        row.cells[column] = showMetric(metric);
        rows.set(key, row);
      }
    }
  }
  return [...rows.values()];
}

/** Only what differs, because traffic is usually the same. */
function trafficChanges(first: Attempt, second: Attempt): Row[] {
  const failure = ({ traffic, document }: Attempt) => {
    const broken = document.design.nodes.find((n) => n.id === traffic!.failure?.componentId);
    return broken ? `${nameOf(broken)}: ${FAILURES[traffic!.failure!.type]}` : t('Nothing fails');
  };
  const value = (attempt: Attempt, key: keyof Omit<Traffic, 'failure'>) =>
    number(attempt.traffic![key]);
  const rows: Row[] = [
    ...FIELDS.map(({ key, label }): Row => ({
      key,
      label,
      cells: [value(first, key), value(second, key)],
    })),
    { key: 'failure', label: t('Break something'), cells: [failure(first), failure(second)] },
  ];
  return rows.filter(({ cells: [left, right] }) => left !== right);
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
  const free = !!first.traffic && !!second.traffic;
  const verdict = ({ outcome }: Attempt) => (outcome.passed ? t('Passed') : t('Targets missed'));
  const changes = free ? trafficChanges(first, second) : [];
  const rows: Row[] = [
    ...(free
      ? changes
      : ([
          { key: 'verdict', label: t('Verdict'), cells: [verdict(first), verdict(second)] },
          { key: 'points', label: t('Complexity points'), cells: [points(first), points(second)] },
          {
            key: 'challenge',
            label: t('Challenge version'),
            cells: [first.challengeVersion, second.challengeVersion],
          },
        ] satisfies Row[])),
    {
      key: 'engine',
      label: t('Engine version'),
      cells: [firstEngine || t('Not recorded'), secondEngine || t('Not recorded')],
    },
    ...(free
      ? measurements(first, second)
      : [...requirements(first, second)].map(([key, [left, right]]): Row => {
          const result = left ?? right!;
          const scenario = pack.scenarios.find((item) => item.id === result.scenarioId);
          return {
            key,
            label: requirementLabel(pack, result),
            test: scenario?.title ?? result.scenarioId,
            cells: [measurement(left), measurement(right)],
          };
        })),
  ];
  const heading = (attempt: Attempt) =>
    t('Attempt {n}', { n: attemptNumber(attempts, attempts.indexOf(attempt)) });
  const options = (other: Attempt) =>
    attempts.map((attempt, index) => (
      <option key={attempt.id} value={attempt.id} disabled={attempt === other}>
        {attemptName(attempts, index)}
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
      {changes.length > 0 && (
        <p className="notice">
          {t('These attempts used different traffic, so a better result can have two causes.')}
        </p>
      )}
      <table>
        <caption>{t('Saved attempt results')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('Result')}</th>
            <th scope="col">{heading(first)}</th>
            <th scope="col">{heading(second)}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, test, cells: [left, right] }) => (
            <tr key={key}>
              <th scope="row">
                {label} {test && <span className="small">{test}</span>}
              </th>
              <td>{left}</td>
              <td>{right}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
