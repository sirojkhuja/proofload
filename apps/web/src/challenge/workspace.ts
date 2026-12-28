import { createContext, use } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';
import {
  initialParams,
  trafficScenarios,
  type ChallengePackage,
  type Traffic,
} from '@proofload/challenge-schema';
import {
  DESIGN_LIMITS,
  connectionId,
  designDocumentSchema,
  hashDesign,
  stableStringify,
  type Architecture,
  type Component,
  type Connection,
  type DesignDocument,
  type SimulationEvidence,
} from '@proofload/domain';
import {
  GENERAL_RULES,
  designCost,
  evaluateOutcome,
  runRules,
  type RuleResult,
} from '@proofload/evaluator';
import { attemptNumber, type Attempt, type Draft, type TestResult } from '@proofload/persistence';
import type { ReviewReport } from '@proofload/review-contracts';
import { ENGINE_VERSION, scenarioApplies } from '@proofload/simulator-adapter';
import { t } from '../app/language.ts';
import { store } from '../app/store.ts';
import { simulateAll } from '../workers/simulate.ts';

export type Step = 'brief' | 'design' | 'test' | 'explain' | 'review';
export type Selection = { type: 'component' | 'connection'; id: string } | null;

export interface Workspace {
  pack: ChallengePackage;
  document: DesignDocument;
  designHash: string;
  /** Structure checks for the design as it is now. */
  rules: RuleResult[];
  past: Architecture[];
  future: Architecture[];
  step: Step;
  selection: Selection;
  /** Components to point out on the canvas. */
  highlighted: string[];
  prediction?: string;
  answers: Record<string, string>;
  hintsShown: number;
  solutionsUnlocked: boolean;
  result?: TestResult;
  review?: ReviewReport;
  attempts: Attempt[];
  running: { share: number } | null;
  runError: string | null;
  /** The scenario and second shown on the canvas. */
  playback: { scenarioId: string; frame: number } | null;
  saveState: 'ready' | 'unavailable';
  /** Set in the playground, where the learner chooses the traffic. */
  traffic?: Traffic;

  setTraffic: (traffic: Traffic) => void;
  retitle: (title: string) => void;
  setStep: (step: Step) => void;
  select: (selection: Selection) => void;
  highlight: (ids: string[]) => void;
  addComponent: (kind: string) => void;
  removeComponent: (id: string) => void;
  setParam: (id: string, param: string, value: number | string) => void;
  rename: (id: string, label: string) => void;
  move: (positions: Record<string, [number, number]>) => void;
  connect: (from: string, to: string) => string | null;
  setCarries: (id: string, on: 'all' | 'read' | 'write') => void;
  setConnection: (
    id: string,
    settings: Pick<Connection, 'timeoutMs' | 'retries' | 'fallback'>,
  ) => void;
  disconnect: (id: string) => void;
  undo: () => void;
  redo: () => void;
  replaceDesign: (design: Architecture) => void;
  /** Brings back the design of an attempt, and its traffic in the playground. */
  restore: (attempt: Attempt) => void;
  importDocument: (text: string) => string | null;
  predict: (id: string) => void;
  answer: (questionId: string, text: string) => void;
  showHint: () => void;
  run: () => Promise<void>;
  cancel: () => void;
  setPlayback: (playback: Workspace['playback']) => void;
  setReview: (review: ReviewReport | undefined) => void;
  reset: () => void;
}

const UNDO_LIMIT = 100;
const SAVE_DELAY_MS = 400;

const newDocument = (pack: ChallengePackage, design: Architecture): DesignDocument =>
  wrapDesign(pack.challenge.id, pack.challenge.version, design);

export const wrapDesign = (
  challengeId: string,
  challengeVersion: string,
  design: Architecture,
): DesignDocument => ({
  schemaVersion: 1,
  id: crypto.randomUUID(),
  challengeId,
  challengeVersion,
  title: design.name,
  design: structuredClone(design),
  updatedAt: new Date().toISOString(),
});

const endOf = (run: SimulationEvidence) => ({
  scenarioId: run.scenarioId,
  frame: run.frames.length - 1,
});

/** The users come with a challenge. In the playground, one group must stay. */
export const canRemove = (w: Workspace, node: Component): boolean =>
  node.kind !== 'client' ||
  (!!w.traffic && w.document.design.nodes.filter((n) => n.kind === 'client').length > 1);

export const isStale = (w: Workspace): boolean =>
  !!w.result &&
  (w.result.designHash !== w.designHash ||
    stableStringify(w.result.traffic) !== stableStringify(w.traffic) ||
    w.result.challengeVersion !== w.pack.challenge.version ||
    w.result.runs.some((r) => r.engineVersion !== ENGINE_VERSION));

export type WorkspaceApi = StoreApi<Workspace> & {
  /** Saves waiting changes now. */
  flush: () => void;
  /** Whether the learner is changing or testing something right now. */
  busy: () => boolean;
  /** The key of the saved draft. */
  key: string;
};

export function createWorkspace(
  pack: ChallengePackage,
  draft: Draft | undefined,
  attempts: Attempt[],
  saveState: Workspace['saveState'],
): WorkspaceApi {
  const { challenge } = pack;
  const playground = !!draft?.traffic;
  /** The storage key. Each playground design has its own. */
  const key = draft?.challengeId ?? challenge.id;
  let controller: AbortController | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  const api = createStore<Workspace>((set, get) => {
    const checks = (design: Architecture) =>
      runRules(challenge, design, pack.scenarios[0], playground ? GENERAL_RULES : undefined);

    const updateHash = async (design: Architecture) => {
      const designHash = await hashDesign(design);
      if (get().document.design === design) set({ designHash });
    };
    const commit = (design: Architecture, extra: Partial<Workspace> = {}) => {
      set((w) => ({
        // A playground test can name a component, so its scenarios follow the design.
        ...(w.traffic
          ? { pack: { ...w.pack, scenarios: trafficScenarios(w.traffic, design) } }
          : {}),
        document: { ...w.document, design, updatedAt: new Date().toISOString() },
        rules: checks(design),
        ...extra,
      }));
      void updateHash(design);
    };
    /** Every edit goes through here, so undo always works and an old run never continues. */
    const edit = (change: (design: Architecture) => void, extra: Partial<Workspace> = {}) => {
      const { document, past } = get();
      const design = structuredClone(document.design);
      change(design);
      get().cancel();
      commit(design, {
        past: [...past, document.design].slice(-UNDO_LIMIT),
        future: [],
        playback: null,
        ...extra,
      });
    };

    const start = draft?.document ?? newDocument(pack, challenge.start);
    void updateHash(start.design);

    return {
      pack,
      document: start,
      designHash: '',
      rules: checks(start.design),
      past: [],
      future: [],
      step: 'brief',
      selection: null,
      highlighted: [],
      prediction: draft?.prediction,
      answers: draft?.answers ?? {},
      hintsShown: draft?.hintsShown ?? 0,
      solutionsUnlocked: draft?.solutionsUnlocked ?? false,
      result: draft?.result,
      review: draft?.review,
      attempts,
      running: null,
      runError: null,
      playback: null,
      saveState,
      traffic: draft?.traffic,

      setTraffic: (traffic) => {
        get().cancel();
        set((w) => ({
          traffic,
          pack: { ...w.pack, scenarios: trafficScenarios(traffic, w.document.design) },
          playback: null,
        }));
      },
      retitle: (title) =>
        set((w) => ({
          document: {
            ...w.document,
            title: title.slice(0, 120),
            updatedAt: new Date().toISOString(),
          },
        })),

      setStep: (step) => set({ step, highlighted: [] }),
      select: (selection) => set({ selection }),
      highlight: (highlighted) => set({ highlighted }),

      addComponent: (kind) => {
        const allowed = challenge.components.find((c) => c.kind === kind);
        if (!allowed || get().document.design.nodes.length >= DESIGN_LIMITS.nodes) return;
        const taken = new Set(get().document.design.nodes.map((n) => n.id));
        const stem = kind.replaceAll('_', '-');
        let id = stem;
        for (let n = 2; taken.has(id); n++) id = `${stem}-${n}`;
        edit(
          (d) => {
            const bottom = Math.max(0, ...d.nodes.map((n) => n.pos[1]));
            const params = initialParams(allowed);
            d.nodes.push({
              id,
              kind,
              label: allowed.label,
              pos: [360, bottom + 130],
              ...(Object.keys(params).length > 0 ? { params } : {}),
            });
          },
          { selection: { type: 'component', id } },
        );
      },
      removeComponent: (id) => {
        const { nodes } = get().document.design;
        const node = nodes.find((n) => n.id === id);
        if (!node || !canRemove(get(), node)) return;
        edit(
          (d) => {
            d.nodes = d.nodes.filter((n) => n.id !== id);
            d.edges = d.edges.filter((e) => e.from !== id && e.to !== id);
          },
          { selection: null, highlighted: [] },
        );
      },
      setParam: (id, param, value) =>
        edit((d) => {
          const node = d.nodes.find((n) => n.id === id);
          if (node) node.params = { ...node.params, [param]: value };
        }),
      rename: (id, label) =>
        edit((d) => {
          const node = d.nodes.find((n) => n.id === id);
          if (node) node.label = label.slice(0, 60);
        }),
      move: (positions) => {
        // Layout does not affect results, so moving keeps the results and the playback.
        const { document, past } = get();
        const design = structuredClone(document.design);
        for (const node of design.nodes) node.pos = positions[node.id] ?? node.pos;
        commit(design, { past: [...past, document.design].slice(-UNDO_LIMIT), future: [] });
      },
      connect: (from, to) => {
        const { edges, nodes } = get().document.design;
        if (from === to) return t('A component cannot connect to itself.');
        if (nodes.find((n) => n.id === to)?.kind === 'client')
          return t('Users only send requests.');
        if (edges.some((e) => e.from === from && e.to === to))
          return t('These are already connected.');
        if (edges.length >= DESIGN_LIMITS.edges) return t('This design has too many connections.');
        const connection: Connection = { from, to };
        edit((d) => d.edges.push(connection), {
          selection: { type: 'connection', id: connectionId(connection) },
        });
        return null;
      },
      setCarries: (id, on) => {
        const current = get().document.design.edges.find((e) => connectionId(e) === id);
        if (!current) return;
        const { on: _old, ...rest } = current;
        const next: Connection = on === 'all' ? rest : { ...rest, on };
        edit(
          (d) => {
            d.edges = d.edges.map((e) => (connectionId(e) === id ? next : e));
          },
          { selection: { type: 'connection', id: connectionId(next) } },
        );
      },
      setConnection: (id, settings) =>
        edit((d) => {
          d.edges = d.edges.map((e) => {
            if (connectionId(e) !== id) return e;
            const next = { ...e, ...settings };
            // Leave out what is switched off, so that equal designs stay equal.
            if (!next.timeoutMs) delete next.timeoutMs;
            if (!next.retries) delete next.retries;
            if (next.fallback !== 'on') delete next.fallback;
            return next;
          });
        }),
      disconnect: (id) =>
        edit(
          (d) => {
            d.edges = d.edges.filter((e) => connectionId(e) !== id);
          },
          { selection: null },
        ),
      undo: () => {
        const { past, future, document } = get();
        const design = past.at(-1);
        if (!design) return;
        get().cancel();
        commit(design, {
          past: past.slice(0, -1),
          future: [document.design, ...future],
          selection: null,
          playback: null,
        });
      },
      redo: () => {
        const { past, future, document } = get();
        const [design, ...rest] = future;
        if (!design) return;
        get().cancel();
        commit(design, {
          past: [...past, document.design],
          future: rest,
          selection: null,
          playback: null,
        });
      },
      replaceDesign: (next) =>
        edit((d) => Object.assign(d, structuredClone(next)), { selection: null, highlighted: [] }),
      restore: ({ document, traffic }) => {
        get().replaceDesign(document.design);
        if (traffic) get().setTraffic(traffic);
      },
      importDocument: (text) => {
        if (text.length > DESIGN_LIMITS.fileBytes)
          return t('This file is too large to be a design.');
        let data: unknown;
        try {
          data = JSON.parse(text);
        } catch {
          return t('This file is not valid JSON.');
        }
        const parsed = designDocumentSchema.safeParse(data);
        if (!parsed.success) return t('This file is not a Proofload design.');
        if (!playground && parsed.data.challengeId !== challenge.id) {
          return t('This design is for another challenge ({id}).', { id: parsed.data.challengeId });
        }
        get().replaceDesign(parsed.data.design);
        return null;
      },

      predict: (prediction) => set({ prediction }),
      answer: (questionId, text) =>
        set((w) => ({ answers: { ...w.answers, [questionId]: text.slice(0, 2000) } })),
      showHint: () => set((w) => ({ hintsShown: Math.min(w.hintsShown + 1, pack.hints.length) })),

      run: async () => {
        get().cancel();
        const { document, traffic } = get();
        const { scenarios: all } = get().pack;
        const { design } = document;
        const rules = checks(design);
        if (rules.some((r) => r.ruleId === 'engine-valid' && r.status === 'fail')) {
          set({ runError: t('Fix the problems in the diagram before you test it.') });
          return;
        }
        const mine = new AbortController();
        controller = mine;
        set({ running: { share: 0 }, runError: null, playback: null });
        try {
          const scenarios = all.filter((s) => scenarioApplies(design, s));
          const runs = await simulateAll(
            design,
            scenarios,
            (share) => controller === mine && set({ running: { share } }),
            mine.signal,
          );
          const result: TestResult = {
            designHash: await hashDesign(design),
            challengeVersion: challenge.version,
            rules,
            runs,
            outcome: evaluateOutcome(challenge, all, design, rules, runs),
            ...(traffic ? { traffic } : {}),
          };
          if (controller !== mine) return;
          const { attempts: earlier } = get();
          const attempt: Attempt = {
            ...result,
            id: crypto.randomUUID(),
            challengeId: key,
            createdAt: new Date().toISOString(),
            number: earlier.length > 0 ? attemptNumber(earlier, 0) + 1 : 1,
            document: structuredClone(document),
            // The playground has no budget, so it has no points.
            ...(traffic ? {} : { complexityPoints: designCost(challenge, design) }),
          };
          set({
            result,
            review: undefined,
            attempts: [attempt, ...earlier].slice(0, 30),
            running: null,
            playback: endOf(runs[0]),
          });
          store.addAttempt(attempt).catch(() => set({ saveState: 'unavailable' }));
        } catch (error) {
          if (controller !== mine) return;
          const cancelled = error instanceof DOMException && error.name === 'AbortError';
          set({ running: null, runError: cancelled ? null : (error as Error).message });
        } finally {
          if (controller === mine) controller = null;
        }
      },
      cancel: () => {
        controller?.abort();
        controller = null;
        if (get().running) set({ running: null });
      },
      setPlayback: (playback) => set({ playback }),
      setReview: (review) => set({ review }),
      reset: () => {
        get().cancel();
        const document = newDocument(pack, challenge.start);
        commit(document.design, {
          document,
          past: [],
          future: [],
          step: 'brief',
          selection: null,
          highlighted: [],
          prediction: undefined,
          answers: {},
          hintsShown: 0,
          solutionsUnlocked: false,
          result: undefined,
          review: undefined,
          playback: null,
          runError: null,
        });
      },
    };
  });

  const save = () => {
    const w = api.getState();
    store
      .saveDraft({
        challengeId: key,
        schemaVersion: 1,
        document: w.document,
        prediction: w.prediction,
        answers: w.answers,
        hintsShown: w.hintsShown,
        solutionsUnlocked: w.solutionsUnlocked,
        result: w.result,
        review: w.review,
        ...(w.traffic ? { traffic: w.traffic } : {}),
      })
      .then(
        () => api.getState().saveState !== 'ready' && api.setState({ saveState: 'ready' }),
        () =>
          api.getState().saveState !== 'unavailable' && api.setState({ saveState: 'unavailable' }),
      );
  };
  /** Saves waiting work at once, before the learner opens another design. */
  const flush = () => {
    if (saveTimer === undefined) return;
    clearTimeout(saveTimer);
    saveTimer = undefined;
    save();
  };
  api.subscribe((now, before) => {
    // Reference designs open once the learner has tested and explained a design of their own.
    if (!now.solutionsUnlocked && now.result && now.step === 'review') {
      const answered = challenge.questions.every((q) => now.answers[q.id]?.trim());
      if (answered) api.setState({ solutionsUnlocked: true });
    }
    const keys = [
      'document',
      'prediction',
      'answers',
      'hintsShown',
      'solutionsUnlocked',
      'result',
      'review',
      'traffic',
    ] as const;
    if (keys.every((k) => now[k] === before[k])) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, SAVE_DELAY_MS);
    // A result took a while to get, so leaving right after the test must not lose it.
    if (now.result !== before.result) flush();
  });
  const busy = () => saveTimer !== undefined || !!api.getState().running;
  return Object.assign(api, { flush, busy, key });
}

/** Never fails: without storage the challenge still works, it just is not saved. */
export async function openWorkspace(pack: ChallengePackage): Promise<WorkspaceApi> {
  const { id } = pack.challenge;
  try {
    const [draft, attempts] = await Promise.all([store.loadDraft(id), store.listAttempts(id)]);
    return createWorkspace(pack, draft, attempts, 'ready');
  } catch {
    return createWorkspace(pack, undefined, [], 'unavailable');
  }
}

export const WorkspaceContext = createContext<WorkspaceApi | null>(null);
export function useWorkspace<T>(selector: (w: Workspace) => T): T {
  const api = use(WorkspaceContext);
  if (!api) throw new Error('useWorkspace needs a WorkspaceContext');
  return useStore(api, selector);
}
export const useWorkspaceApi = (): WorkspaceApi => use(WorkspaceContext)!;
