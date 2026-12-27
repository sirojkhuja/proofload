import type { ChallengePackage } from '@proofload/challenge-schema';
import type { Architecture, SimulationEvidence } from '@proofload/domain';
import {
  buildEvidenceRegistry,
  evaluateOutcome,
  runRules,
  type Outcome,
  type RuleResult,
} from '@proofload/evaluator';
import { validateReview } from '@proofload/review-contracts';
import { runScenario, scenarioApplies } from '@proofload/simulator-adapter';
import type { ContentIssue } from './load.ts';
import { unknownSentences } from './sentences.ts';

export interface Evaluation {
  rules: RuleResult[];
  runs: SimulationEvidence[];
  outcome: Outcome;
}

/** Rules, every scenario that applies, and the outcome. */
export async function evaluateDesign(
  pack: ChallengePackage,
  design: Architecture,
): Promise<Evaluation> {
  const rules = runRules(pack.challenge, design, pack.scenarios[0]);
  const runs: SimulationEvidence[] = [];
  const engineValid = rules.find((r) => r.ruleId === 'engine-valid')?.status === 'pass';
  if (engineValid) {
    for (const scenario of pack.scenarios) {
      if (scenarioApplies(design, scenario)) runs.push(await runScenario(design, scenario));
    }
  }
  return {
    rules,
    runs,
    outcome: evaluateOutcome(pack.challenge, pack.scenarios, design, rules, runs),
  };
}

/**
 * Proves that solutions pass and that flawed designs fail for exactly the stated reasons.
 * `evaluate` can be replaced to run designs in parallel.
 */
export async function verifyOutcomes(
  pack: ChallengePackage,
  evaluate: (design: Architecture) => Promise<Evaluation> = (d) => evaluateDesign(pack, d),
): Promise<{
  issues: ContentIssue[];
  evaluations: { id: string; type: 'solution' | 'flawed'; evaluation: Evaluation }[];
}> {
  const issues: ContentIssue[] = [];
  const evaluations: Awaited<ReturnType<typeof verifyOutcomes>>['evaluations'] = [];

  const solutions = pack.solutions.map((s) => evaluate(s.design));
  const flawed = pack.flawed.map((f) => evaluate(f.design));
  // Wait for all of them, so a failure in one does not leave others running unobserved.
  await Promise.all([...solutions, ...flawed]);

  for (const [i, s] of pack.solutions.entries()) {
    const evaluation = await solutions[i];
    evaluations.push({ id: s.id, type: 'solution', evaluation });
    if (evaluation.outcome.passed) continue;
    const failed = [
      ...evaluation.rules.filter((r) => r.status === 'fail').map((r) => r.message),
      ...evaluation.outcome.requirements
        .filter((r) => r.status === 'fail' || r.status === 'not_run')
        .map((r) => `${r.requirementId} in ${r.scenarioId}: ${r.status}, measured ${r.actual}`),
    ];
    issues.push({
      file: `solutions/${s.id}.json`,
      pointer: '/design',
      message: `the solution does not pass. ${failed.join('; ')}`,
    });
  }

  for (const [i, f] of pack.flawed.entries()) {
    const evaluation = await flawed[i];
    evaluations.push({ id: f.id, type: 'flawed', evaluation });
    const actual = [
      ...evaluation.rules.filter((r) => r.status === 'fail').map((r) => `rule ${r.ruleId}`),
      ...evaluation.outcome.requirements
        .filter((r) => r.status === 'fail')
        .map((r) => `requirement ${r.requirementId} in ${r.scenarioId}`),
    ];
    const expected = [
      ...f.expected.failedRules.map((id) => `rule ${id}`),
      ...f.expected.failedRequirements.map(
        (e) => `requirement ${e.requirementId} in ${e.scenarioId}`,
      ),
    ];
    const missing = expected.filter((e) => !actual.includes(e));
    const surprising = actual.filter((a) => !expected.includes(a));
    if (missing.length > 0 || surprising.length > 0) {
      const parts = [
        missing.length ? `did not fail as expected: ${missing.join(', ')}` : '',
        surprising.length ? `also failed: ${surprising.join(', ')}` : '',
      ].filter(Boolean);
      issues.push({ file: `flawed/${f.id}.json`, pointer: '/expected', message: parts.join('; ') });
    }
  }
  const own = new Set(pack.scenarios.flatMap((s) => s.limitations));
  for (const { id, type, evaluation } of evaluations) {
    for (const text of unknownSentences(evaluation).filter((s) => !own.has(s))) {
      const file = `${type === 'flawed' ? 'flawed' : 'solutions'}/${id}.json`;
      const message = `causes a message that cannot be translated. Add it to messages.ts: ${text}`;
      issues.push({ file, pointer: '/design', message });
    }
  }
  // The example must meet the same standard as a real review.
  const { sampleReview } = pack;
  const about = evaluations.find((e) => e.id === sampleReview.design);
  const example = [...pack.solutions, ...pack.flawed].find((d) => d.id === sampleReview.design);
  if (about && example) {
    const { removed } = validateReview(sampleReview.review, {
      evidence: buildEvidenceRegistry({
        pack,
        design: example.design,
        answers: sampleReview.answers,
        ...about.evaluation,
      }),
      componentIds: example.design.nodes.map((n) => n.id),
      contextText: [...pack.challenge.brief, ...pack.challenge.assumptions].join(' '),
    });
    for (const { where, reason } of removed) {
      issues.push({ file: 'sample-review.json', pointer: `/review/${where}`, message: reason });
    }
  }
  return { issues, evaluations };
}
