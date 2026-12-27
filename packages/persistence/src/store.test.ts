import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DesignDocument, SimulationEvidence } from '@proofload/domain';
import { Store, attemptNumber, type Attempt, type Draft } from './index.ts';

const document: DesignDocument = {
  schemaVersion: 1,
  id: 'd1',
  challengeId: 'url-shortener',
  challengeVersion: '1.0.0',
  title: 'Mine',
  design: { schema: 'loadsketch/design@1', name: 'Mine', nodes: [], edges: [] },
  updatedAt: '2026-12-26T10:00:00.000Z',
};
const draft: Draft = {
  challengeId: 'url-shortener',
  schemaVersion: 1,
  document,
  answers: { bottleneck: 'The database' },
  hintsShown: 1,
  solutionsUnlocked: false,
};
const attempt = (n: number): Attempt => ({
  id: `a${n}`,
  challengeId: 'url-shortener',
  createdAt: new Date(1_800_000_000_000 + n * 1000).toISOString(),
  document,
  designHash: 'h',
  challengeVersion: '1.0.0',
  rules: [],
  runs: [{ frames: [{ t: 1 }] } as unknown as SimulationEvidence],
  outcome: { passed: false, requirements: [] },
});

let store: Store;
let n = 0;
beforeEach(() => {
  store = new Store(`test-${n++}`);
});

describe('Store', () => {
  it('restores a draft', async () => {
    await store.saveDraft(draft);
    expect(await store.loadDraft('url-shortener')).toEqual(draft);
    expect(await store.loadDraft('other')).toBeUndefined();
  });

  it('ignores a damaged or unknown draft instead of crashing', async () => {
    await store.saveDraft({ ...draft, document: { broken: true } as unknown as DesignDocument });
    expect(await store.loadDraft('url-shortener')).toBeUndefined();
    await store.saveDraft({ ...draft, schemaVersion: 9 as 1 });
    expect(await store.loadDraft('url-shortener')).toBeUndefined();
  });

  it('keeps the newest 30 attempts, without chart data', async () => {
    for (let i = 0; i < 33; i++) await store.addAttempt(attempt(i));
    const list = await store.listAttempts('url-shortener');
    expect(list).toHaveLength(30);
    expect(list[0].id).toBe('a32');
    expect(list[0].runs[0].frames).toEqual([]);
  });

  it('keeps the number of an attempt when older ones are gone', () => {
    const list = [
      { ...attempt(5), number: 32 },
      { ...attempt(4), number: 31 },
      attempt(3),
      attempt(2),
    ];
    expect(list.map((_, i) => attemptNumber(list, i))).toEqual([32, 31, 30, 29]);
    const old = [attempt(2), attempt(1)];
    expect(old.map((_, i) => attemptNumber(old, i))).toEqual([2, 1]);
  });

  it('deletes a draft with its own attempts only', async () => {
    await store.saveDraft(draft);
    await store.addAttempt(attempt(1));
    await store.addAttempt({ ...attempt(2), challengeId: 'other' });
    await store.deleteDraft('url-shortener');
    expect(await store.loadDraft('url-shortener')).toBeUndefined();
    expect(await store.listAttempts('url-shortener')).toEqual([]);
    expect(await store.listAttempts('other')).toHaveLength(1);
  });

  it('exports and deletes everything', async () => {
    await store.saveDraft(draft);
    await store.addAttempt(attempt(1));
    expect(await store.exportAll()).toMatchObject({ drafts: [{}], attempts: [{}] });
    await store.deleteAll();
    expect(await store.exportAll()).toMatchObject({ drafts: [], attempts: [] });
  });

  it('remembers passed challenges and finished lessons', async () => {
    const passed = { ...attempt(1), outcome: { passed: true, requirements: [] } };
    await store.saveDraft(draft);
    await store.saveDraft({ ...draft, challengeId: 'playground:d1' });
    await store.addAttempt(passed);
    await store.addAttempt({ ...passed, id: 'p1', challengeId: 'playground:d1' });
    await store.finishLesson('capacity');
    await store.deleteDraft('url-shortener');
    expect(await store.progress()).toEqual({
      started: new Set(),
      passed: new Set(['url-shortener']),
      lessons: new Set(['capacity']),
      designs: 1,
    });
  });

  it('finds challenges passed before progress was recorded', async () => {
    const name = `test-${n++}`;
    const old = await openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('drafts', { keyPath: 'challengeId' });
        const attempts = db.createObjectStore('attempts', { keyPath: 'id' });
        attempts.createIndex('byChallenge', 'challengeId');
      },
    });
    await old.put('attempts', { ...attempt(1), outcome: { passed: true, requirements: [] } });
    await old.put('attempts', { ...attempt(2), challengeId: 'other' });
    old.close();
    const upgraded = new Store(name);
    expect((await upgraded.progress()).passed).toEqual(new Set(['url-shortener']));
    expect(await upgraded.listAllAttempts()).toHaveLength(2);
  });

  it('imports an exported file without losing newer work', async () => {
    const simple = (id: number) => ({ ...attempt(id), runs: [] });
    await store.saveDraft(draft);
    await store.saveDraft({ ...draft, challengeId: 'other' });
    await store.addAttempt(simple(1));
    await store.finishLesson('capacity');
    const file = JSON.stringify(await store.exportAll());

    const target = new Store(`test-${n++}`);
    const newer = {
      ...draft,
      document: { ...document, title: 'Newer', updatedAt: '2026-12-27T10:00:00.000Z' },
    };
    await target.saveDraft(newer);
    expect(await target.importAll(file)).toEqual({ added: 3, skipped: 0 });
    expect((await target.loadDraft('url-shortener'))?.document.title).toBe('Newer');
    expect(await target.loadDraft('other')).toBeDefined();
    expect(await target.listAttempts('url-shortener')).toHaveLength(1);
    expect((await target.progress()).lessons).toEqual(new Set(['capacity']));
    expect(await target.importAll(file)).toEqual({ added: 0, skipped: 0 });
  });

  it('refuses other files and leaves out damaged work', async () => {
    expect(await store.importAll('no')).toBeUndefined();
    expect(await store.importAll('{"nodes":[]}')).toBeUndefined();
    const file = { drafts: [draft, { ...draft, answers: 'x' }], attempts: [{ id: 1 }] };
    expect(await store.importAll(JSON.stringify(file))).toEqual({ added: 1, skipped: 2 });
  });
});
