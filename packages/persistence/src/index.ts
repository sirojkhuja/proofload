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

/** When an item last changed here, so that accounts can keep several browsers the same. */
interface ChangeRecord {
  /** `draft:`, `attempt:` or `done:`, and the key of the item. */
  id: string;
  changedAt: string;
  deleted?: true;
  /** 1 until the account has it. A number, because an index cannot hold a boolean. */
  pending: 0 | 1;
}
/** A change on its way to or from the account. */
export interface SyncItem {
  id: string;
  changedAt: string;
  /** JSON, or null when the item was deleted. */
  data: string | null;
}
export interface Account {
  /** The account that this browser's work belongs to. */
  owner: string;
  /** The last revision that was received. */
  revision: number;
}

interface Schema extends DBSchema {
  drafts: { key: string; value: Draft };
  attempts: { key: string; value: Attempt; indexes: { byChallenge: string } };
  done: { key: string; value: Done };
  changes: { key: string; value: ChangeRecord; indexes: { byPending: number } };
  account: { key: 'account'; value: Account };
}
type Name = 'drafts' | 'attempts' | 'done' | 'changes' | 'account';
type Change = IDBPTransaction<Schema, Name[], 'readwrite'>;
const ALL: Name[] = ['drafts', 'attempts', 'done', 'changes', 'account'];
const KINDS = { draft: 'drafts', attempt: 'attempts', done: 'done' } as const;
type Kind = keyof typeof KINDS;
const parts = (id: string): [Kind, string] => {
  const at = id.indexOf(':');
  return [id.slice(0, at) as Kind, id.slice(at + 1)];
};

const NAME = 'proofload';
const VERSION = 3;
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

/** The server accepts requests up to 4 MB, and a letter can take several bytes. */
const MAX_SENT = { characters: 1_000_000, items: 200 };

export class Store {
  /** Called after the learner's work changed in this tab. */
  onChange: (() => void) | undefined;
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
        if (oldVersion < 3) {
          const changes = db.createObjectStore('changes', { keyPath: 'id' });
          changes.createIndex('byPending', 'pending');
          db.createObjectStore('account');
          const add = (id: string, changedAt: string) => changes.put({ id, changedAt, pending: 1 });
          for (const d of await tx.objectStore('drafts').getAll()) {
            // A damaged draft has no document. It stays where it is and is never sent.
            const { success, data } = designDocumentSchema.safeParse(d.document);
            if (success) await add(`draft:${d.challengeId}`, data.updatedAt);
          }
          for (const a of await tx.objectStore('attempts').getAll()) {
            await add(`attempt:${a.id}`, a.createdAt);
          }
          for (const d of await tx.objectStore('done').getAll()) await add(`done:${d.id}`, d.at);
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

  /** Runs a change of the learner's work. Everything in it is saved, or nothing. */
  async #change(work: (tx: Change) => Promise<void>): Promise<void> {
    const tx = (await this.#db).transaction(ALL, 'readwrite');
    await work(tx);
    await tx.done;
    this.onChange?.();
  }

  /** Always later than the change before, even when the clock was set back. */
  async #mark(tx: Change, id: string, deleted?: true): Promise<void> {
    const changes = tx.objectStore('changes');
    const last = await changes.get(id);
    const time = Math.max(Date.now(), last ? Date.parse(last.changedAt) + 1 : 0);
    const changedAt = new Date(time).toISOString();
    await changes.put({ id, changedAt, pending: 1, ...(deleted && { deleted }) });
  }

  async #delete(tx: Change, id: string): Promise<void> {
    const [kind, key] = parts(id);
    await tx.objectStore(KINDS[kind]).delete(key);
    await this.#mark(tx, id, true);
  }

  async #putDraft(tx: Change, draft: Draft): Promise<void> {
    await tx.objectStore('drafts').put(draft);
    await this.#mark(tx, `draft:${draft.challengeId}`);
  }

  /** Deletes the draft and its attempts. */
  async deleteDraft(challengeId: string): Promise<void> {
    await this.#change(async (tx) => {
      const ids = await tx.objectStore('attempts').index('byChallenge').getAllKeys(challengeId);
      for (const id of ids) await this.#delete(tx, `attempt:${id}`);
      await this.#delete(tx, `draft:${challengeId}`);
    });
  }

  async saveDraft(draft: Draft): Promise<void> {
    await this.#change((tx) => this.#putDraft(tx, draft));
  }

  /** Newest first. */
  async listAttempts(challengeId: string): Promise<Attempt[]> {
    const all = await (await this.#db).getAllFromIndex('attempts', 'byChallenge', challengeId);
    return all.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addAttempt(attempt: Attempt): Promise<void> {
    await this.#change(async (tx) => {
      await this.#putAttempt(tx, attempt);
      await this.#trim(tx, attempt.challengeId);
    });
  }

  async #putAttempt(tx: Change, attempt: Attempt): Promise<void> {
    // The chart data is large and only needed for the current result.
    const runs = attempt.runs.map((r) => ({ ...r, frames: [] }));
    await tx.objectStore('attempts').put({ ...attempt, runs });
    await this.#mark(tx, `attempt:${attempt.id}`);
    if (attempt.outcome.passed && !isPlayground(attempt.challengeId)) {
      await this.#putDone(tx, { id: `challenge:${attempt.challengeId}`, at: attempt.createdAt });
    }
  }

  async #trim(tx: Change, challengeId: string): Promise<void> {
    const attempts = tx.objectStore('attempts');
    const all = await attempts.index('byChallenge').getAll(challengeId);
    const old = all.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(MAX_ATTEMPTS);
    for (const a of old) await this.#delete(tx, `attempt:${a.id}`);
  }

  /** Keeps the first time. */
  async #putDone(tx: Change, done: Done): Promise<void> {
    const known = await tx.objectStore('done').get(done.id);
    if (known && known.at <= done.at) return;
    await tx.objectStore('done').put(done);
    await this.#mark(tx, `done:${done.id}`);
  }

  async finishLesson(id: string): Promise<void> {
    const at = new Date().toISOString();
    await this.#change((tx) => this.#putDone(tx, { id: `lesson:${id}`, at }));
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

    let added = 0;
    await this.#change(async (tx) => {
      for (const draft of drafts) {
        const known = await tx.objectStore('drafts').get(draft.challengeId);
        if (known && known.document.updatedAt >= draft.document.updatedAt) continue;
        await this.#putDraft(tx, draft);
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
    });
    return { added, skipped };
  }

  /** Deletes the learner's work here and, after the next sync, in the account. */
  async deleteAll(): Promise<void> {
    await this.#change(async (tx) => {
      const [drafts, attempts, done] = await Promise.all([
        tx.objectStore('drafts').getAllKeys(),
        tx.objectStore('attempts').getAllKeys(),
        tx.objectStore('done').getAllKeys(),
      ]);
      for (const key of drafts) await this.#delete(tx, `draft:${key}`);
      for (const key of attempts) await this.#delete(tx, `attempt:${key}`);
      for (const key of done) await this.#delete(tx, `done:${key}`);
    });
  }

  /** Empties this browser. An account keeps its copy. */
  async forget(): Promise<void> {
    const tx = (await this.#db).transaction(ALL, 'readwrite');
    await Promise.all([...ALL.map((name) => tx.objectStore(name).clear()), tx.done]);
  }

  async account(): Promise<Account | undefined> {
    return (await this.#db).get('account', 'account');
  }

  /** From now on this browser's work belongs to this account, so all of it has to be sent. */
  async joinAccount(owner: string): Promise<void> {
    await this.leaveAccount();
    await (await this.#db).put('account', { owner, revision: 0 }, 'account');
  }

  /** Keeps the work here, but no longer connects it to an account. */
  async leaveAccount(): Promise<void> {
    const tx = (await this.#db).transaction(ALL, 'readwrite');
    const changes = tx.objectStore('changes');
    for (const change of await changes.getAll()) {
      if (change.deleted) await changes.delete(change.id);
      else await changes.put({ ...change, pending: 1 });
    }
    await tx.objectStore('account').clear();
    await tx.done;
  }

  /** The next changes for the account, and whether there are others after them. */
  async changesToSend(): Promise<{ items: SyncItem[]; more: boolean }> {
    const tx = (await this.#db).transaction(ALL);
    const waiting = await tx.objectStore('changes').index('byPending').getAll(1);
    const items: SyncItem[] = [];
    let characters = 0;
    for (const { id, changedAt, deleted } of waiting) {
      if (items.length >= MAX_SENT.items || characters >= MAX_SENT.characters) {
        return { items, more: true };
      }
      const [kind, key] = parts(id);
      const value = deleted ? undefined : await tx.objectStore(KINDS[kind]).get(key);
      const data = value ? JSON.stringify(withoutFrames(value)) : null;
      // Something this large cannot be a design. The server would refuse the whole request.
      if (data && data.length > MAX_SENT.characters) continue;
      characters += data?.length ?? 0;
      items.push({ id, changedAt, data });
    }
    return { items, more: false };
  }

  /** Remembers that the account has these. Something that changed since then stays waiting. */
  async markSent(items: SyncItem[]): Promise<void> {
    const tx = (await this.#db).transaction('changes', 'readwrite');
    for (const { id, changedAt } of items) {
      const now = await tx.store.get(id);
      if (now?.changedAt === changedAt) await tx.store.put({ ...now, pending: 0 });
    }
    await tx.done;
  }

  /** Saves what other browsers changed, and returns the ids of what is different now. */
  async receive(items: SyncItem[], revision: number): Promise<string[]> {
    const tx = (await this.#db).transaction(ALL, 'readwrite');
    const received: string[] = [];
    for (const { id, changedAt, data } of items) {
      const known = await tx.objectStore('changes').get(id);
      if (known && known.changedAt >= changedAt) continue;
      const [kind, key] = parts(id);
      if (!Object.hasOwn(KINDS, kind)) continue;
      if (data === null) await tx.objectStore(KINDS[kind]).delete(key);
      else if (!(await this.#putReceived(tx, kind, key, data))) continue;
      const deleted = data === null ? { deleted: true as const } : {};
      await tx.objectStore('changes').put({ id, changedAt, pending: 0, ...deleted });
      received.push(id);
    }
    const account = await tx.objectStore('account').get('account');
    if (account && revision > account.revision) {
      await tx.objectStore('account').put({ ...account, revision }, 'account');
    }
    await tx.done;
    return received;
  }

  /** Returns false for something this version cannot read, such as work from a newer one. */
  async #putReceived(tx: Change, kind: Kind, key: string, data: string): Promise<boolean> {
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      return false;
    }
    if (kind === 'draft') {
      const draft = draftSchema.safeParse(json).data as Draft | undefined;
      if (draft?.challengeId !== key) return false;
      // The chart data is not sent, so keep it if this is still the same test.
      const mine = (await tx.objectStore('drafts').get(key))?.result;
      const result = draft.result?.runs[0]?.runId === mine?.runs[0]?.runId ? mine : draft.result;
      await tx.objectStore('drafts').put({ ...draft, ...(result && { result }) });
      return true;
    }
    if (kind === 'attempt') {
      const attempt = attemptSchema.safeParse(json).data as Attempt | undefined;
      if (attempt?.id !== key) return false;
      await tx.objectStore('attempts').put(attempt);
      return true;
    }
    const done = doneSchema.safeParse(json).data;
    if (done?.id !== key) return false;
    await tx.objectStore('done').put(done);
    return true;
  }
}

/** The chart data is large, and running the test again brings it back. */
function withoutFrames(value: Draft | Attempt | Done): Draft | Attempt | Done {
  if (!('result' in value) || !value.result) return value;
  const runs = value.result.runs.map((r) => ({ ...r, frames: [] }));
  return { ...value, result: { ...value.result, runs } };
}
