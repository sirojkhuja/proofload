import type { EvidenceItem } from '@proofload/domain';
import type { ReviewResponse } from './schema.ts';

export interface ReviewContext {
  evidence: EvidenceItem[];
  componentIds: string[];
  /** Other text the reviewer was given, such as the brief. Numbers in it may be repeated. */
  contextText: string;
  /** The review writes 1.5 as 1,5 and 6,700 as 6 700. */
  decimalComma?: boolean;
}
export interface RemovedStatement {
  where: string;
  reason: string;
}

const UNIT =
  '(?:\\s*(%|percent|ms\\b|milliseconds?|seconds?|s\\b|\\/s|x\\b|×|(?:мс|сек|с)(?!\\p{L})|\\/с(?!\\p{L})))?';
const NUMBER = new RegExp(`(?<![\\w.])(\\d[\\d,]*(?:\\.\\d+)?)${UNIT}`, 'giu');
/** Groups of three digits after a space belong together, as in 6 700. */
const COMMA_NUMBER = new RegExp(
  `(?<![\\w.,])(\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?!\\d)(?:,\\d+)?|\\d+(?:[.,]\\d+)?)${UNIT}`,
  'giu',
);

interface Quantity {
  value: number;
  unit: string;
  text: string;
}
const normalUnit = (unit = ''): string => {
  const u = unit.toLowerCase();
  if (u === 'percent') return '%';
  if (u === 'x') return '×';
  if (u.startsWith('millisecond') || u === 'мс') return 'ms';
  if (u === '/с') return '/s';
  if (u === 'с' || u === 'сек') return 's';
  return u.startsWith('second') ? 's' : u;
};
export const findQuantities = (text: string, decimalComma = false): Quantity[] =>
  [...text.matchAll(decimalComma ? COMMA_NUMBER : NUMBER)].map((m) => ({
    value: Number(
      decimalComma
        ? m[1].replace(/[ \u00a0\u202f]/g, '').replace(',', '.')
        : m[1].replaceAll(',', ''),
    ),
    unit: normalUnit(m[2]),
    text: m[0].trim(),
  }));

/** Allows normal rounding: 64.4% may be written as 64%, and 6,667 as 6,700. */
function closeEnough(claimed: number, known: number): boolean {
  if (claimed === known) return true;
  const digits = String(claimed).split('.')[1]?.length ?? 0;
  if (Math.abs(claimed - known) <= 0.5 * 10 ** -digits) return true;
  return known >= 1000 && Math.abs(claimed - known) / known <= 0.01;
}

/**
 * Finds a measurement the reviewer made up. Whole numbers below ten with no unit are allowed,
 * because they usually count things ("two replicas").
 */
function inventedNumber(text: string, known: Quantity[], decimalComma: boolean): string | null {
  for (const claim of findQuantities(text, decimalComma)) {
    if (!claim.unit && Number.isInteger(claim.value) && claim.value < 10) continue;
    // "551 ms" must match a time. A count that happens to be 551 does not support it.
    const supported = known.some(
      (k) =>
        (claim.unit === k.unit || !claim.unit || (claim.unit === '/s' && !k.unit)) &&
        closeEnough(claim.value, k.value),
    );
    if (!supported) return claim.text;
  }
  return null;
}

/**
 * Removes every statement that is not supported by the evidence we sent. This is the boundary
 * between what the AI says and what the learner sees as fact.
 */
export function validateReview(
  response: ReviewResponse,
  { evidence, componentIds, contextText, decimalComma = false }: ReviewContext,
): { review: ReviewResponse; removed: RemovedStatement[] } {
  const byId = new Map(evidence.map((e) => [e.id, e]));
  const known = [
    ...evidence.flatMap((e) => [
      ...findQuantities(e.text, decimalComma),
      ...(e.value === undefined ? [] : [{ value: e.value, unit: e.unit ?? '', text: '' }]),
    ]),
    ...findQuantities(contextText, decimalComma),
  ];
  const removed: RemovedStatement[] = [];

  const problem = (refs: string[], text: string): string | null => {
    if (refs.length === 0) return 'cites no evidence';
    const unknown = refs.find((r) => !byId.has(r));
    if (unknown) return `cites unknown evidence "${unknown}"`;
    // The rubric says what to look for. It is not proof of anything the learner did.
    if (refs.every((r) => byId.get(r)?.kind === 'rubric_item')) return 'cites only the rubric';
    const invented = inventedNumber(text, known, decimalComma);
    return invented ? `states "${invented}", which is not in the evidence` : null;
  };
  const keep = (where: string, reason: string | null): boolean => {
    if (reason) removed.push({ where, reason });
    return reason === null;
  };

  const strengths = response.strengths.filter((s, i) =>
    keep(`strengths[${i}]`, problem(s.evidenceRefs, `${s.title} ${s.explanation}`)),
  );

  const findings = response.findings
    .filter((f, i) => {
      const unknown = f.affectedComponentIds.find((id) => !componentIds.includes(id));
      const reason = unknown
        ? `names unknown component "${unknown}"`
        : problem(f.evidenceRefs, `${f.title} ${f.explanation} ${f.tradeoff ?? ''}`);
      return keep(`findings[${i}]`, reason);
    })
    .map((f) => {
      // "Critical" means a requirement failed, so it needs a failed check to back it.
      const backed = f.evidenceRefs.some((r) => byId.get(r)?.status === 'fail');
      return f.severity === 'critical' && !backed ? { ...f, severity: 'medium' as const } : f;
    });

  const seen = new Set<string>();
  const rubricAssessments = response.rubricAssessments.filter((a, i) => {
    const where = `rubricAssessments[${i}]`;
    if (byId.get(`rubric:${a.rubricItemId}`)?.kind !== 'rubric_item') {
      return keep(where, `assesses unknown rubric item "${a.rubricItemId}"`);
    }
    if (seen.has(a.rubricItemId)) return keep(where, 'assesses the same rubric item twice');
    seen.add(a.rubricItemId);
    const unknown = a.evidenceRefs.find((r) => !byId.has(r));
    if (unknown) return keep(where, `cites unknown evidence "${unknown}"`);
    const invented = inventedNumber(a.explanation, known, decimalComma);
    return keep(where, invented ? `states "${invented}", which is not in the evidence` : null);
  });

  const cleanText = (where: string, text: string | null): string | null => {
    if (!text) return null;
    const invented = inventedNumber(text, known, decimalComma);
    return keep(where, invented ? `states "${invented}", which is not in the evidence` : null)
      ? text
      : null;
  };

  return {
    review: {
      summary: cleanText('summary', response.summary) ?? '',
      strengths,
      findings: findings.toSorted((a, b) => severityRank(a.severity) - severityRank(b.severity)),
      rubricAssessments,
      // Suggestions may propose new values ("try 6 replicas"), so numbers are not checked here.
      nextExperiment: response.nextExperiment,
      nextQuestion: response.nextQuestion,
    },
    removed,
  };
}

const severityRank = (severity: string): number =>
  ['critical', 'high', 'medium', 'low'].indexOf(severity);
