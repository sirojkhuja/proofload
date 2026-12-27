import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  designDocumentSchema,
  type DesignDocument,
  type SimulationEvidence,
} from '@proofload/domain';
import type { Traffic } from '@proofload/challenge-schema';
import type { Outcome, RuleResult } from '@proofload/evaluator';
import type { ReviewReport } from '@proofload/review-contracts';

export interface TestResult {
  designHash: string;
  challengeVersion: string;
  rules: RuleResult[];
  runs: SimulationEvidence[];
  outcome: Outcome;
  /** Set for playground designs, which the learner tests with their own traffic. */
  traffic?: Traffic;
}

/** The learner's current work on one challenge, or one playground design. */
export interface Draft {
  /** A challenge id, or `playground:` and the id of the design. */
  challengeId: string;
  schemaVersion: 1;
  document: DesignDocument;
  prediction?: string;
  answers: Record<string, string>;
  hintsShown: number;
  solutionsUnlocked: boolean;
  result?: TestResult;
  review?: ReviewReport;
  traffic?: Traffic;
}

/** A finished test. Never changed afterwards, so history stays true when challenges change. */
export interface Attempt extends TestResult {
  id: string;
  /** The key of the draft: a challenge id, or `playground:` and the id of the design. */
  challengeId: string;
  createdAt: string;
  /** Counts up and never changes. Absent on attempts saved before numbers were recorded. */
  number?: number;
  document: DesignDocument;
  /** Absent on attempts saved before points were recorded. */
  complexityPoints?: number;
}

/** The number of an attempt in a list with the newest first. Old attempts are counted by place. */
export function attemptNumber(attempts: Attempt[], index: number): number {
  const own = attempts[index].number;
  if (own !== undefined) return own;
  const known = attempts.findLastIndex((a, i) => i < index && a.number !== undefined);
  return known < 0 ? attempts.length - index : attempts[known].number! - (index - known);
}

interface Schema extends DBSchema {
  drafts: { key: string; value: Draft };
  attempts: { key: string; value: Attempt; indexes: { byChallenge: string } };
}

const NAME = 'proofload';
const VERSION = 1;
const MAX_ATTEMPTS = 30;
export const PLAYGROUND_PREFIX = 'playground:';

export class Store {
  readonly #db: Promise<IDBPDatabase<Schema>>;

  constructor(name = NAME) {
    this.#db = openDB<Schema>(name, VERSION, {
      // Add one step per version, and never edit an old step.
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('drafts', { keyPath: 'challengeId' });
          db.createObjectStore('attempts', { keyPath: 'id' }).createIndex(
            'byChallenge',
            'challengeId',
          );
        }
      },
      blocking: (_current, _blocked, event) => (event.target as IDBDatabase).close(),
    });
    // Callers see the failure when they use the store. This avoids an unhandled rejection.
    this.#db.catch(() => {});
  }

  /** Returns nothing if the saved draft can no longer be read safely. */
  async loadDraft(challengeId: string): Promise<Draft | undefined> {
    const draft = await (await this.#db).get('drafts', challengeId);
    if (draft?.schemaVersion !== 1) return undefined;
    return designDocumentSchema.safeParse(draft.document).success ? draft : undefined;
  }

  /** Newest first. Drafts that can no longer be read are left out, not deleted. */
  async listPlaygroundDrafts(): Promise<Draft[]> {
    const range = IDBKeyRange.bound(PLAYGROUND_PREFIX, `${PLAYGROUND_PREFIX}\uffff`);
    const drafts = await (await this.#db).getAll('drafts', range);
    return drafts
      .filter((d) => d.schemaVersion === 1 && designDocumentSchema.safeParse(d.document).success)
      .toSorted((a, b) => b.document.updatedAt.localeCompare(a.document.updatedAt));
  }

  /** Deletes the draft and its attempts. */
  async deleteDraft(challengeId: string): Promise<void> {
    const tx = (await this.#db).transaction(['drafts', 'attempts'], 'readwrite');
    const attempts = tx.objectStore('attempts');
    const [ids] = await Promise.all([
      attempts.index('byChallenge').getAllKeys(challengeId),
      tx.objectStore('drafts').delete(challengeId),
    ]);
    await Promise.all([...ids.map((id) => attempts.delete(id)), tx.done]);
  }

  async saveDraft(draft: Draft): Promise<void> {
    await (await this.#db).put('drafts', draft);
  }

  /** Newest first. */
  async listAttempts(challengeId: string): Promise<Attempt[]> {
    const all = await (await this.#db).getAllFromIndex('attempts', 'byChallenge', challengeId);
    return all.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addAttempt(attempt: Attempt): Promise<void> {
    const db = await this.#db;
    // The chart data is large and only needed for the current result.
    const slim = { ...attempt, runs: attempt.runs.map((r) => ({ ...r, frames: [] })) };
    await db.put('attempts', slim);
    const old = (await this.listAttempts(attempt.challengeId)).slice(MAX_ATTEMPTS);
    await Promise.all(old.map((a) => db.delete('attempts', a.id)));
  }

  /** Everything saved in this browser, for the learner to keep. */
  async exportAll(): Promise<{ exportedAt: string; drafts: Draft[]; attempts: Attempt[] }> {
    const db = await this.#db;
    const [drafts, attempts] = await Promise.all([db.getAll('drafts'), db.getAll('attempts')]);
    return { exportedAt: new Date().toISOString(), drafts, attempts };
  }

  async deleteAll(): Promise<void> {
    const tx = (await this.#db).transaction(['drafts', 'attempts'], 'readwrite');
    await Promise.all([
      tx.objectStore('drafts').clear(),
      tx.objectStore('attempts').clear(),
      tx.done,
    ]);
  }
}
