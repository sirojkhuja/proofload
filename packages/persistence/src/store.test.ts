import 'fake-indexeddb/auto';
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
});
