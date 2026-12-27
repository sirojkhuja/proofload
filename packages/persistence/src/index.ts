import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { z } from 'zod';
import {
  designDocumentSchema,
  type DesignDocument,
  type SimulationEvidence,
} from '@proofload/domain';
import type { Traffic } from '@proofload/challenge-schema';
import type { Outcome, RuleResult } from '@proofload/evaluator';
import type { ReviewReport } from '@proofload/review-contracts';
import { attemptSchema, doneSchema, draftSchema } from './schema.ts';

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

/** A challenge the learner has passed or a lesson they have finished. It stays when work is deleted. */
export interface Done {
  /** `challenge:` or `lesson:` and its id. */
  id: string;
  at: string;
}

/** What the learner has reached, without the large results. */
export interface Progress {
  /** Ids of challenges with saved work. */
  started: Set<string>;
  passed: Set<string>;
  lessons: Set<string>;
  /** The number of saved playground designs. */
  designs: number;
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
  done: { key: string; value: Done };
}
type Name = 'drafts' | 'attempts' | 'done';
type Change = IDBPTransaction<Schema, Name[], 'readwrite'>;
const ALL: Name[] = ['drafts', 'attempts', 'done'];

const NAME = 'proofload';
const VERSION = 2;
const MAX_ATTEMPTS = 30;
export const PLAYGROUND_PREFIX = 'playground:';
const isPlayground = (key: string) => key.startsWith(PLAYGROUND_PREFIX);

const backupSchema = z.object({
  drafts: z.array(z.unknown()),
  attempts: z.array(z.unknown()),
  done: z.array(z.unknown()).default([]),
});
/** The largest file that is read. A browser full of work is a few megabytes. */
export const MAX_BACKUP_BYTES = 50_000_000;

export class Store {
  readonly #db: Promise<IDBPDatabase<Schema>>;

  constructor(name = NAME) {
    this.#db = openDB<Schema>(name, VERSION, {
      // Add one step per version, and never edit an old step.
      async upgrade(db, oldVersion, _newVersion, tx) {
        if (oldVersion < 1) {
          db.createObjectStore('drafts', { keyPath: 'challengeId' });
          db.createObjectStore('attempts', { keyPath: 'id' }).createIndex(
            'byChallenge',
            'challengeId',
          );
        }
        if (oldVersion < 2) {
          const done = db.createObjectStore('done', { keyPath: 'id' });
          for (const { challengeId, createdAt, outcome } of await tx
            .objectStore('attempts')
            .getAll()) {
            if (!outcome.passed || isPlayground(challengeId)) continue;
            const id = `challenge:${challengeId}`;
            const known = await done.get(id);
            if (!known || createdAt < known.at) await done.put({ id, at: createdAt });
          }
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
    const tx = (await this.#db).transaction(ALL, 'readwrite');
    await this.#putAttempt(tx, attempt);
    await this.#trim(tx, attempt.challengeId);
    await tx.done;
  }

  async #putAttempt(tx: Change, attempt: Attempt): Promise<void> {
    // The chart data is large and only needed for the current result.
    const runs = attempt.runs.map((r) => ({ ...r, frames: [] }));
    await tx.objectStore('attempts').put({ ...attempt, runs });
    if (attempt.outcome.passed && !isPlayground(attempt.challengeId)) {
      await this.#putDone(tx, { id: `challenge:${attempt.challengeId}`, at: attempt.createdAt });
    }
  }

  async #trim(tx: Change, challengeId: string): Promise<void> {
    const attempts = tx.objectStore('attempts');
    const all = await attempts.index('byChallenge').getAll(challengeId);
    const old = all.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(MAX_ATTEMPTS);
    await Promise.all(old.map((a) => attempts.delete(a.id)));
  }

  /** Keeps the first time. */
  async #putDone(tx: Change, done: Done): Promise<void> {
    const known = await tx.objectStore('done').get(done.id);
    if (!known || done.at < known.at) await tx.objectStore('done').put(done);
  }

  async finishLesson(id: string): Promise<void> {
    const tx = (await this.#db).transaction(ALL, 'readwrite');
    await this.#putDone(tx, { id: `lesson:${id}`, at: new Date().toISOString() });
    await tx.done;
  }

  async progress(): Promise<Progress> {
    const db = await this.#db;
    const [drafts, done] = await Promise.all([db.getAllKeys('drafts'), db.getAllKeys('done')]);
    const idsOf = (kind: string) =>
      new Set(done.filter((d) => d.startsWith(kind)).map((d) => d.slice(kind.length)));
    const started = drafts.filter((d) => !isPlayground(d));
    return {
      started: new Set(started),
      passed: idsOf('challenge:'),
      lessons: idsOf('lesson:'),
      designs: drafts.length - started.length,
    };
  }

  /** The attempts of every challenge and design, newest first. */
  async listAllAttempts(): Promise<Attempt[]> {
    const all = await (await this.#db).getAll('attempts');
    return all.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Everything saved in this browser, for the learner to keep. */
  async exportAll(): Promise<{
    exportedAt: string;
    drafts: Draft[];
    attempts: Attempt[];
    done: Done[];
  }> {
    const db = await this.#db;
    const [drafts, attempts, done] = await Promise.all([
      db.getAll('drafts'),
      db.getAll('attempts'),
      db.getAll('done'),
    ]);
    return { exportedAt: new Date().toISOString(), drafts, attempts, done };
  }

  /**
   * Adds the work from an exported file. Of two drafts, the one with the latest design stays.
   * Returns nothing if the text is not such a file.
   */
  async importAll(text: string): Promise<{ added: number; skipped: number } | undefined> {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return undefined;
    }
    const file = backupSchema.safeParse(data);
    if (!file.success) return undefined;
    let skipped = 0;
    const read = <T>(schema: z.ZodType<T>, items: unknown[]): T[] =>
      items.flatMap((item) => {
        const result = schema.safeParse(item);
        if (!result.success) skipped++;
        return result.success ? [result.data] : [];
      });
    const drafts = read<Draft>(draftSchema, file.data.drafts);
    const attempts = read<Attempt>(attemptSchema, file.data.attempts);
    const done = read<Done>(doneSchema, file.data.done);

    const tx = (await this.#db).transaction(ALL, 'readwrite');
    let added = 0;
    for (const draft of drafts) {
      const known = await tx.objectStore('drafts').get(draft.challengeId);
      if (known && known.document.updatedAt >= draft.document.updatedAt) continue;
      await tx.objectStore('drafts').put(draft);
      added++;
    }
    for (const attempt of attempts) {
      if (await tx.objectStore('attempts').getKey(attempt.id)) continue;
      await this.#putAttempt(tx, attempt);
      added++;
    }
    for (const id of new Set(attempts.map((a) => a.challengeId))) await this.#trim(tx, id);
    for (const item of done) {
      if (!(await tx.objectStore('done').getKey(item.id))) added++;
      await this.#putDone(tx, item);
    }
    await tx.done;
    return { added, skipped };
  }

  async deleteAll(): Promise<void> {
    const tx = (await this.#db).transaction(ALL, 'readwrite');
    await Promise.all([...ALL.map((name) => tx.objectStore(name).clear()), tx.done]);
  }
}
