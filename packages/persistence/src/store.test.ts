import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignDocument, SimulationEvidence } from '@proofload/domain';
import { Store, attemptNumber, type Attempt, type Draft, type SyncItem } from './index.ts';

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

  describe('with an account', () => {
    /** Stands for the server: the latest change wins, and each request is a revision. */
    function createServer() {
      const items = new Map<string, SyncItem & { revision: number }>();
      let revision = 0;
      return async (browser: Store) => {
        const { items: sent } = await browser.changesToSend();
        const since = (await browser.account())!.revision;
        if (sent.length > 0) revision++;
        for (const item of sent) {
          const known = items.get(item.id);
          if (!known || item.changedAt > known.changedAt) items.set(item.id, { ...item, revision });
        }
        const news = [...items.values()].filter((i) => i.revision > since);
        const received = await browser.receive(news, revision);
        await browser.markSent(sent);
        return { sent: sent.map((i) => i.id), received };
      };
    }
    const titled = (title: string): Draft => ({ ...draft, document: { ...document, title } });
    const titleIn = async (s: Store) => (await s.loadDraft('url-shortener'))?.document.title;
    let other: Store;
    let sync: ReturnType<typeof createServer>;
    beforeEach(async () => {
      other = new Store(`test-${n++}`);
      sync = createServer();
      await store.joinAccount('ada');
      await other.joinAccount('ada');
    });

    it('brings work to another browser, and sends nothing twice', async () => {
      await store.saveDraft(draft);
      await store.addAttempt({ ...attempt(1), runs: [] });
      await store.finishLesson('capacity');
      expect((await sync(store)).sent).toHaveLength(3);
      expect(await sync(store)).toEqual({ sent: [], received: [] });
      expect((await sync(other)).received).toHaveLength(3);
      expect(await sync(other)).toEqual({ sent: [], received: [] });
      expect(await other.loadDraft('url-shortener')).toEqual(draft);
      expect(await other.listAttempts('url-shortener')).toHaveLength(1);
      expect((await other.progress()).lessons).toEqual(new Set(['capacity']));
    });

    it('keeps the latest change', async () => {
      await store.saveDraft(titled('First'));
      await new Promise((resolve) => setTimeout(resolve, 5));
      await other.saveDraft(titled('Second'));
      await sync(other);
      await sync(store);
      expect(await titleIn(store)).toBe('Second');
      // Also when the clock of this browser is behind.
      vi.spyOn(Date, 'now').mockReturnValue(0);
      await store.saveDraft(titled('Third'));
      vi.restoreAllMocks();
      await sync(store);
      await sync(other);
      expect(await titleIn(other)).toBe('Third');
    });

    it('deletes everywhere, or only here', async () => {
      await store.saveDraft(draft);
      await sync(store);
      await sync(other);
      await other.forget();
      await other.joinAccount('ada');
      await sync(other);
      expect(await other.loadDraft('url-shortener')).toBeDefined();
      await other.deleteAll();
      await sync(other);
      await sync(store);
      expect(await store.loadDraft('url-shortener')).toBeUndefined();
    });

    it('keeps a change that was made while sending', async () => {
      await store.saveDraft(titled('First'));
      const { items } = await store.changesToSend();
      await store.saveDraft(titled('Second'));
      await store.markSent(items);
      expect((await store.changesToSend()).items).toHaveLength(1);
    });

    it('sends everything again after moving to another account', async () => {
      await store.saveDraft(draft);
      await store.addAttempt(attempt(1));
      await store.deleteDraft('url-shortener');
      await store.finishLesson('capacity');
      await sync(store);
      await store.joinAccount('grace');
      expect((await store.changesToSend()).items.map((i) => i.id)).toEqual([
        'done:lesson:capacity',
      ]);
    });

    it('ignores what it cannot read', async () => {
      const at = '2026-12-26T10:00:00.000Z';
      const bad = [
        { id: 'draft:x', changedAt: at, data: '{' },
        { id: 'draft:x', changedAt: at, data: JSON.stringify(draft) },
        { id: 'attempt:x', changedAt: at, data: '{}' },
        { id: 'toString:x', changedAt: at, data: '{}' },
      ];
      expect(await store.receive(bad, 4)).toEqual([]);
      expect((await store.account())?.revision).toBe(4);
    });

    it('sends the chart data of no test, and keeps its own', async () => {
      const run = { runId: 'r', frames: [{ t: 1 }] } as unknown as SimulationEvidence;
      const result = { ...attempt(1), runs: [run] };
      await store.saveDraft({ ...draft, result });
      const { items } = await store.changesToSend();
      expect(JSON.parse(items[0].data!).result.runs[0].frames).toEqual([]);
      expect((await store.loadDraft('url-shortener'))?.result?.runs[0].frames).toHaveLength(1);
    });
  });
});
