import { loadPlayground } from '@proofload/challenge-loader';
import {
  localize,
  trafficScenarios,
  type ChallengePackage,
  type Playground,
  type Traffic,
} from '@proofload/challenge-schema';
import type { Architecture, ParamValue } from '@proofload/domain';
import { PLAYGROUND_PREFIX, type Draft } from '@proofload/persistence';
import { engineDefault } from '@proofload/simulator-adapter';
import data from '../../../../content/playground/playground.json';
import { t } from '../app/language.ts';
import { wrapDesign } from '../challenge/workspace.ts';

const loaded = loadPlayground(data);
// CI validates this file, so this only happens while someone edits it.
if (!loaded.ok) throw new Error(loaded.issues.map((i) => `${i.pointer}: ${i.message}`).join('\n'));
export const playground: Playground = localize(loaded.playground, t);

const ID = 'playground';
const VERSION = '1.0.0';

/**
 * The workspace and the canvas expect a challenge, so the playground is one without targets, a
 * budget or questions.
 */
export const playgroundPack = (design: Architecture, traffic: Traffic): ChallengePackage => ({
  challenge: {
    schemaVersion: 1,
    id: ID,
    version: VERSION,
    title: t('Playground'),
    summary: '',
    difficulty: 'beginner',
    estimatedMinutes: 5,
    topics: [],
    learningObjectives: [],
    brief: [],
    requirements: { functional: [], nonFunctional: [], budgetPoints: Number.MAX_SAFE_INTEGER },
    traffic: { averageReadRps: 0, averageWriteRps: 0, description: '' },
    assumptions: [],
    outOfScope: [],
    components: playground.components,
    connectionSettings: ['timeoutMs', 'retries', 'fallback'],
    prediction: { prompt: '', options: [] },
    questions: [],
    scenarios: [],
    solutions: [],
    flawed: [],
    start: design,
  },
  rubric: { schemaVersion: 1, version: VERSION, items: [] },
  hints: [],
  scenarios: trafficScenarios(traffic, design),
  solutions: [],
  flawed: [],
  sampleReview: {
    schemaVersion: 1,
    design: ID,
    note: '',
    answers: {},
    review: {
      summary: '',
      strengths: [],
      findings: [],
      rubricAssessments: [],
      nextExperiment: '',
      nextQuestion: '',
    },
  },
});

/**
 * Designs from a challenge, a file or a link can leave settings out. Writing down what the engine
 * would use shows the learner the real values, without changing the results.
 */
export function withAllSettings(design: Architecture): Architecture {
  const nodes = design.nodes.map((node) => {
    const known = playground.components.find((c) => c.kind === node.kind);
    if (!known) return node;
    const params: Record<string, ParamValue> = { ...node.params };
    for (const { param } of [...known.editable, ...known.choices]) {
      const value = params[param] ?? engineDefault(node.kind, param);
      if (value !== undefined) params[param] = typeof value === 'object' ? value.mean : value;
    }
    return { ...node, params };
  });
  return { ...design, nodes };
}

export function newDraft(design: Architecture, traffic: Traffic, title = t(design.name)): Draft {
  const document = { ...wrapDesign(ID, VERSION, withAllSettings(design)), title };
  return {
    challengeId: `${PLAYGROUND_PREFIX}${document.id}`,
    schemaVersion: 1,
    document,
    answers: {},
    hintsShown: 0,
    solutionsUnlocked: false,
    traffic,
  };
}
