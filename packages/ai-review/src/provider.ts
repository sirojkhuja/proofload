import type { ReviewResponse } from '@proofload/review-contracts';

export interface ReviewPrompt {
  system: string;
  user: string;
}

/** The only thing the rest of the app knows about an AI provider. */
export interface ReviewProvider {
  id: string;
  model: string;
  /** Returns the model that answered, which can differ from the one requested. */
  review: (
    prompt: ReviewPrompt,
    signal?: AbortSignal,
  ) => Promise<{ response: ReviewResponse; model: string }>;
}

export type ReviewErrorCode =
  | 'invalid_key'
  | 'no_access'
  | 'rate_limited'
  | 'unavailable'
  | 'network'
  | 'declined'
  | 'invalid_response'
  | 'cancelled';

/** Exported so that translations can be checked. */
export const REVIEW_ERRORS: Record<ReviewErrorCode, string> = {
  invalid_key: 'The provider did not accept this API key. Check it and try again.',
  no_access: 'This API key cannot use the review model. Check your account’s credit and access.',
  rate_limited: 'The provider is limiting requests. Wait a minute, then try again.',
  unavailable: 'The provider is not available right now. Try again in a few minutes.',
  network: 'Could not reach the provider. Check your connection and any content blockers.',
  declined: 'The provider declined to review this text. Edit your answers and try again.',
  invalid_response: 'The review came back incomplete, so it is not shown. Try again.',
  cancelled: 'The review was cancelled.',
};

/** Safe to show. It never contains the key, the request or the provider's raw message. */
export class ReviewError extends Error {
  readonly code: ReviewErrorCode;
  constructor(code: ReviewErrorCode) {
    super(REVIEW_ERRORS[code]);
    this.name = 'ReviewError';
    this.code = code;
  }
}
