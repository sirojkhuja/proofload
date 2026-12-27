import {
  validateReview,
  type RemovedStatement,
  type ReviewReport,
} from '@proofload/review-contracts';
import {
  PROMPT_VERSION,
  buildPrompt,
  quotableText,
  visibleEvidence,
  type ReviewInput,
  type ReviewMode,
} from './prompt.ts';
import { ReviewError, type ReviewProvider } from './provider.ts';

/** Asks for a review, removes unsupported statements and returns what is safe to show. */
export async function reviewDesign(
  provider: ReviewProvider,
  input: ReviewInput,
  meta: { designHash: string; engineVersion: string },
  options: { mode?: ReviewMode; signal?: AbortSignal } = {},
): Promise<{ report: ReviewReport; removed: RemovedStatement[] }> {
  const mode = options.mode ?? 'evidence';
  const { response, model } = await provider.review(buildPrompt(input, mode), options.signal);
  const { review, removed } = validateReview(response, {
    evidence: visibleEvidence(input.evidence, mode),
    componentIds: input.design.nodes.map((n) => n.id),
    contextText: quotableText(input),
    decimalComma: input.language?.decimalComma,
  });
  // Nothing useful survived, so showing the rest would look like a review without being one.
  if (review.findings.length + review.strengths.length + review.rubricAssessments.length === 0) {
    throw new ReviewError('invalid_response');
  }
  return {
    report: {
      ...review,
      schemaVersion: 1,
      challengeId: input.pack.challenge.id,
      challengeVersion: input.pack.challenge.version,
      promptVersion: PROMPT_VERSION,
      provider: provider.id,
      model,
      createdAt: new Date().toISOString(),
      removedCount: removed.length,
      ...meta,
    },
    removed,
  };
}
