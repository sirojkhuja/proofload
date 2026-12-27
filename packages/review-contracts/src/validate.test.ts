import { describe, expect, it } from 'vitest';
import type { EvidenceItem } from '@proofload/domain';
import {
  findQuantities,
  reviewResponseSchema,
  validateReview,
  type ReviewResponse,
} from './index.ts';

const evidence: EvidenceItem[] = [
  {
    id: 'req:fast:peak',
    kind: 'requirement_check',
    label: '',
    text: 'Needs at most 200 ms, measured 551 ms.',
    status: 'fail',
  },
  {
    id: 'sim:peak:db:utilization',
    kind: 'simulation_metric',
    label: '',
    text: 'Database, busy: 99.7%.',
    value: 99.7,
    unit: '%',
  },
  { id: 'rubric:capacity', kind: 'rubric_item', label: '', text: 'Finds the bottleneck.' },
  { id: 'answer:q1', kind: 'learner_answer', label: '', text: 'I think 42 replicas would do.' },
];
const context = {
  evidence,
  componentIds: ['db', 'api'],
  contextText: '10,000 redirects per second',
};
const finding: ReviewResponse['findings'][number] = {
  title: 'The database is full',
  category: 'capacity',
  severity: 'high',
  explanation: 'It is 99.7% busy.',
  evidenceRefs: ['sim:peak:db:utilization'],
  affectedComponentIds: ['db'],
  suggestedImprovement: 'Try 6 replicas.',
  tradeoff: null,
  confidence: 'high',
};
const response = (change: Partial<ReviewResponse>): ReviewResponse => ({
  summary: 'A clear start.',
  strengths: [],
  findings: [],
  rubricAssessments: [],
  nextExperiment: null,
  nextQuestion: null,
  ...change,
});
const check = (change: Partial<typeof finding>) =>
  validateReview(response({ findings: [{ ...finding, ...change }] }), context);

describe('validateReview', () => {
  it('keeps supported findings, including rounded numbers', () => {
    expect(check({}).removed).toEqual([]);
    expect(
      check({ explanation: 'About 100% busy at 10,000 per second, in 551 ms.' }).removed,
    ).toEqual([]);
  });

  it.each<[string, Partial<typeof finding>, RegExp]>([
    ['no evidence', { evidenceRefs: [] }, /cites no evidence/],
    ['unknown evidence', { evidenceRefs: ['sim:chaos:p95'] }, /unknown evidence/],
    ['only the rubric', { evidenceRefs: ['rubric:capacity'] }, /only the rubric/],
    ['an unknown component', { affectedComponentIds: ['redis'] }, /unknown component/],
    ['an invented measurement', { explanation: 'It handles 8,250 reads.' }, /"8,250"/],
    ['the wrong unit', { explanation: 'It is 551% busy.' }, /"551%"/],
    [
      'a measurement that matches only a count',
      { explanation: 'It takes 10,000 ms.' },
      /"10,000 ms"/,
    ],
    ['an invented small measurement', { explanation: 'Reads take 7 ms.' }, /"7 ms"/],
  ])('removes a finding with %s', (_name, change, reason) => {
    const { review, removed } = check(change);
    expect(review.findings).toEqual([]);
    expect(removed[0].reason).toMatch(reason);
  });

  it('lowers "critical" when no check failed', () => {
    expect(check({ severity: 'critical' }).review.findings[0].severity).toBe('medium');
    const backed = check({ severity: 'critical', evidenceRefs: ['req:fast:peak'] });
    expect(backed.review.findings[0].severity).toBe('critical');
  });

  it('checks the summary and rubric assessments too', () => {
    const { review, removed } = validateReview(
      response({
        summary: 'You reached 73% success.',
        rubricAssessments: [
          {
            rubricItemId: 'capacity',
            status: 'addressed',
            explanation: 'Good.',
            evidenceRefs: ['answer:q1'],
          },
          { rubricItemId: 'capacity', status: 'unclear', explanation: 'Again.', evidenceRefs: [] },
          { rubricItemId: 'style', status: 'addressed', explanation: 'Nice.', evidenceRefs: [] },
        ],
      }),
      context,
    );
    expect(review.summary).toBe('');
    expect(review.rubricAssessments).toHaveLength(1);
    expect(removed).toHaveLength(3);
  });

  it('reads numbers written with a decimal comma', () => {
    const read = (text: string) =>
      findQuantities(text, true).map(({ value, unit }) => [value, unit]);
    expect(read('6 700/с, 99,5% и 1\u00a0234,5 мс за 3 с')).toEqual([
      [6700, '/s'],
      [99.5, '%'],
      [1234.5, 'ms'],
      [3, 's'],
    ]);
    // A word that starts with the letter of a unit is not a unit.
    expect(read('20 серверов')).toEqual([[20, '']]);
    expect(findQuantities('6,700/s and 99.5%').map((q) => q.value)).toEqual([6700, 99.5]);
  });

  it('has no way to express pass or fail', () => {
    expect(reviewResponseSchema.safeParse({ ...response({}), passed: true }).success).toBe(false);
  });
});
