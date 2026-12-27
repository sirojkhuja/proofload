import type { z } from 'zod';
import {
  challengeSchema,
  flawedSchema,
  hintsSchema,
  playgroundSchema,
  rubricSchema,
  sampleReviewSchema,
  scenarioSchema,
  solutionSchema,
  toStored,
  type AllowedComponent,
  type ChallengePackage,
  type Playground,
} from '@proofload/challenge-schema';
import type { Architecture, ParamValue } from '@proofload/domain';
import { RULES } from '@proofload/evaluator';
import { isKnownKind, paramProblem } from '@proofload/simulator-adapter';

/** Reads as `scenarios/peak.json#/faults/0/type: reason`. */
export interface ContentIssue {
  file: string;
  pointer: string;
  message: string;
}
export type LoadResult =
  { ok: true; pack: ChallengePackage } | { ok: false; issues: ContentIssue[] };

const pointer = (path: PropertyKey[]): string => `/${path.map(String).join('/')}`;

type Report = (path: PropertyKey[], message: string) => void;

const paramProblems = (kind: string, params: Record<string, ParamValue>): [string, string][] =>
  Object.entries(params).flatMap(([name, value]) => {
    const problem = paramProblem(kind, name, value);
    return problem ? [[name, problem] as [string, string]] : [];
  });

function designProblems(design: Architecture, report: Report): void {
  design.nodes.forEach((node, i) => {
    if (!isKnownKind(node.kind)) {
      report(['nodes', i, 'kind'], `the engine has no component "${node.kind}"`);
      return;
    }
    for (const [name, message] of paramProblems(node.kind, node.params ?? {})) {
      report(['nodes', i, 'params', name], message);
    }
  });
}

/** Every setting must exist in the engine, and every value the learner can pick must be legal. */
function checkComponents(components: AllowedComponent[], report: Report): void {
  components.forEach((c, i) => {
    if (!isKnownKind(c.kind)) {
      report(['components', i, 'kind'], `the engine has no component "${c.kind}"`);
      return;
    }
    for (const [name, message] of paramProblems(c.kind, c.given)) {
      report(['components', i, 'given', name], message);
    }
    const params = [...Object.keys(c.given), ...[...c.editable, ...c.choices].map((e) => e.param)];
    const checkWhen = (path: PropertyKey[], when?: { param: string; value: string }) => {
      const choice = c.choices.find((o) => o.param === when?.param);
      if (when && !choice?.options.some((o) => o.value === when.value)) {
        report([...path, 'when'], 'must name one of the choices and one of its options');
      }
    };
    params.forEach((name, j) => {
      if (params.indexOf(name) !== j) report(['components', i], `sets "${name}" twice`);
    });
    c.choices.forEach((choice, j) => {
      const path = ['components', i, 'choices', j];
      choice.options.forEach((o, k) => {
        const problem = paramProblem(c.kind, choice.param, o.value);
        if (problem) report([...path, 'options', k, 'value'], problem);
      });
      if (!choice.options.some((o) => o.value === choice.initial)) {
        report([...path, 'initial'], 'is not one of the options');
      }
      checkWhen(path, choice.when);
    });
    c.editable.forEach((e, j) => {
      const path = ['components', i, 'editable', j];
      if (e.min > e.max) report([...path, 'min'], 'is larger than max');
      const problem =
        paramProblem(c.kind, e.param, toStored(e, e.min)) ??
        paramProblem(c.kind, e.param, toStored(e, e.max));
      if (problem) report([...path, 'param'], problem);
      if (e.initial !== undefined && (e.initial < e.min || e.initial > e.max)) {
        report([...path, 'initial'], 'is outside min and max');
      }
      checkWhen(path, e.when);
    });
  });
}

/** Checks the playground's components and examples. */
export function loadPlayground(
  data: unknown,
): { ok: true; playground: Playground } | { ok: false; issues: ContentIssue[] } {
  const issues: ContentIssue[] = [];
  const report: Report = (path, message) =>
    issues.push({ file: 'playground.json', pointer: pointer(path), message });
  const parsed = playgroundSchema.safeParse(data);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) report(issue.path, issue.message);
    return { ok: false, issues };
  }
  const { components, examples } = parsed.data;
  checkComponents(components, report);
  examples.forEach((e, i) => {
    designProblems(e.design, (path, message) =>
      report(['examples', i, 'design', ...path], message),
    );
    const { failure } = e.traffic;
    if (failure && !e.design.nodes.some((n) => n.id === failure.componentId)) {
      report(['examples', i, 'traffic', 'failure'], `no component "${failure.componentId}"`);
    }
  });
  return issues.length > 0 ? { ok: false, issues } : { ok: true, playground: parsed.data };
}

/**
 * Builds a challenge from parsed JSON files, keyed by path inside the challenge folder. It never
 * reads the file system, so the web app and the command line use the same code.
 */
export function loadChallenge(files: Record<string, unknown>): LoadResult {
  const issues: ContentIssue[] = [];
  const report = (file: string, path: PropertyKey[], message: string) =>
    issues.push({ file, pointer: pointer(path), message });

  function read<S extends z.ZodType>(file: string, schema: S): z.output<S> | undefined {
    if (!Object.hasOwn(files, file)) {
      report(file, [], 'file is missing');
      return undefined;
    }
    const parsed = schema.safeParse(files[file]);
    if (parsed.success) return parsed.data;
    for (const issue of parsed.error.issues) report(file, issue.path, issue.message);
    return undefined;
  }
  const readAll = <S extends z.ZodType<{ id: string }>>(
    folder: string,
    ids: string[],
    schema: S,
  ): z.output<S>[] =>
    ids.flatMap((id) => {
      const file = `${folder}/${id}.json`;
      const value = read(file, schema);
      if (!value) return [];
      if (value.id !== id) report(file, ['id'], `must be "${id}", like the file name`);
      return [value];
    });

  const challenge = read('challenge.json', challengeSchema);
  const rubric = read('rubric.json', rubricSchema);
  const hints = read('hints.json', hintsSchema);
  const sampleReview = read('sample-review.json', sampleReviewSchema);
  if (!challenge) return { ok: false, issues };
  const scenarios = readAll('scenarios', challenge.scenarios, scenarioSchema);
  const solutions = readAll('solutions', challenge.solutions, solutionSchema);
  const flawed = readAll('flawed', challenge.flawed, flawedSchema);

  // Files nobody references are usually a typo in challenge.json.
  const known = new Set([
    'challenge.json',
    'rubric.json',
    'hints.json',
    'sample-review.json',
    ...challenge.scenarios.map((id) => `scenarios/${id}.json`),
    ...challenge.solutions.map((id) => `solutions/${id}.json`),
    ...challenge.flawed.map((id) => `flawed/${id}.json`),
  ]);
  for (const file of Object.keys(files)) {
    if (!known.has(file)) report(file, [], 'file is not listed in challenge.json');
  }

  const kinds = new Set(challenge.components.map((c) => c.kind));
  const checkParams = (
    file: string,
    path: PropertyKey[],
    kind: string,
    params: Record<string, ParamValue>,
  ) => paramProblems(kind, params).forEach(([name, m]) => report(file, [...path, name], m));
  const checkDesign = (file: string, path: PropertyKey[], design: Architecture) =>
    designProblems(design, (inner, message) => report(file, [...path, ...inner], message));

  checkComponents(challenge.components, (path, message) => report('challenge.json', path, message));
  checkDesign('challenge.json', ['start'], challenge.start);

  const clients = challenge.start.nodes.filter((n) => n.kind === 'client').map((n) => n.id);
  const scenarioIds = new Set(challenge.scenarios);
  challenge.requirements.nonFunctional.forEach((r, i) => {
    if (r.client && !clients.includes(r.client)) {
      const path = ['requirements', 'nonFunctional', i, 'client'];
      report('challenge.json', path, `no group of users "${r.client}" in the starting design`);
    }
    r.scenarios.forEach((id, j) => {
      if (!scenarioIds.has(id)) {
        const path = ['requirements', 'nonFunctional', i, 'scenarios', j];
        report('challenge.json', path, `unknown scenario "${id}"`);
      }
    });
  });
  if (rubric) {
    const rubricIds = new Set(rubric.items.map((r) => r.id));
    challenge.questions.forEach((q, i) =>
      q.rubricItemIds.forEach((id, j) => {
        if (!rubricIds.has(id)) {
          report(
            'challenge.json',
            ['questions', i, 'rubricItemIds', j],
            `unknown rubric item "${id}"`,
          );
        }
      }),
    );
  }

  for (const s of scenarios) {
    const file = `scenarios/${s.id}.json`;
    const mixed = Object.keys(s.run.mix ?? {});
    const covered = clients.every((id) => mixed.includes(id)) && mixed.length === clients.length;
    if ((s.run.mix || clients.length > 1) && !covered) {
      report(file, ['run', 'mix'], `must give a share to exactly: ${clients.join(', ')}`);
    }
    if (s.onlyWith && !kinds.has(s.onlyWith)) {
      report(file, ['onlyWith'], `"${s.onlyWith}" is not available in this challenge`);
    }
    s.faults.forEach((f, i) => {
      if ('targetKind' in f && !kinds.has(f.targetKind)) {
        report(
          file,
          ['faults', i, 'targetKind'],
          `"${f.targetKind}" is not available in this challenge`,
        );
      }
      if (f.atS >= s.run.durationS) report(file, ['faults', i, 'atS'], 'starts after the run ends');
    });
    s.overrides.forEach((o, i) => checkParams(file, ['overrides', i, 'params'], o.kind, o.params));
  }

  for (const role of ['reference', 'alternative'] as const) {
    if (!solutions.some((s) => s.role === role)) {
      report('challenge.json', ['solutions'], `needs at least one ${role} solution`);
    }
  }
  for (const s of solutions) checkDesign(`solutions/${s.id}.json`, ['design'], s.design);

  const ruleIds = new Set(RULES.map((r) => r.id));
  const requirements = challenge.requirements.nonFunctional;
  for (const f of flawed) {
    const file = `flawed/${f.id}.json`;
    checkDesign(file, ['design'], f.design);
    if (f.expected.failedRequirements.length + f.expected.failedRules.length === 0) {
      report(file, ['expected'], 'must name at least one failure');
    }
    f.expected.failedRules.forEach((id, i) => {
      if (!ruleIds.has(id)) report(file, ['expected', 'failedRules', i], `unknown rule "${id}"`);
    });
    f.expected.failedRequirements.forEach((e, i) => {
      const requirement = requirements.find((r) => r.id === e.requirementId);
      if (!requirement?.scenarios.includes(e.scenarioId)) {
        const path = ['expected', 'failedRequirements', i];
        report(file, path, `no requirement "${e.requirementId}" for scenario "${e.scenarioId}"`);
      }
    });
  }

  if (sampleReview) {
    const file = 'sample-review.json';
    if (![...solutions, ...flawed].some((d) => d.id === sampleReview.design)) {
      report(file, ['design'], `unknown design "${sampleReview.design}"`);
    }
    for (const id of Object.keys(sampleReview.answers)) {
      if (!challenge.questions.some((q) => q.id === id)) {
        report(file, ['answers', id], 'no question has this id');
      }
    }
  }

  if (issues.length > 0 || !rubric || !hints || !sampleReview) return { ok: false, issues };
  return {
    ok: true,
    pack: { challenge, rubric, hints: hints.hints, scenarios, solutions, flawed, sampleReview },
  };
}
