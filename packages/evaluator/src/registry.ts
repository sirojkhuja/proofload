import type { ChallengePackage } from '@proofload/challenge-schema';
import {
  ENGLISH,
  METRICS,
  componentName,
  formatMetric,
  type Architecture,
  type EvidenceItem,
  type Language,
  type SimulationEvidence,
} from '@proofload/domain';
import type { Outcome } from './outcome.ts';
import type { RuleResult } from './rules.ts';

export const evidenceId = {
  metric: (scenarioId: string, key: string) => `sim:${scenarioId}:${key}`,
  component: (scenarioId: string, componentId: string, key: string) =>
    `sim:${scenarioId}:${componentId}:${key}`,
  diagnostic: (scenarioId: string, index: number) => `diag:${scenarioId}:${index}`,
  rule: (ruleId: string) => `rule:${ruleId}`,
  requirement: (requirementId: string, scenarioId: string) => `req:${requirementId}:${scenarioId}`,
  rubric: (itemId: string) => `rubric:${itemId}`,
  answer: (questionId: string) => `answer:${questionId}`,
};

/**
 * Gives every fact a stable id. A review may cite these and nothing else. The learner and the
 * reviewer get the same text, in the learner's language.
 */
export function buildEvidenceRegistry(input: {
  pack: ChallengePackage;
  design: Architecture;
  rules: RuleResult[];
  runs: SimulationEvidence[];
  outcome: Outcome;
  answers: Record<string, string>;
  language?: Language;
}): EvidenceItem[] {
  const { pack, design, rules, runs, outcome, answers, language = ENGLISH } = input;
  const { t, message } = language;
  const items: EvidenceItem[] = [];
  // Playground scenarios have English titles with a component name in them.
  const scenarioTitle = (id: string) =>
    message(pack.scenarios.find((s) => s.id === id)?.title ?? id);
  const nameOf = (id: string) => {
    const node = design.nodes.find((n) => n.id === id);
    return node ? t(componentName(node)) : id;
  };

  for (const r of outcome.requirements) {
    const metric = { key: r.target.metric, value: r.target.value };
    // An old result can come from a time when the learner used another language.
    const label =
      pack.challenge.requirements.nonFunctional.find((n) => n.id === r.requirementId)?.label ??
      r.label;
    const value = formatMetric(metric, language);
    const wanted =
      r.target.operator === 'lte'
        ? t('at most {value}', { value })
        : t('at least {value}', { value });
    const measured =
      r.actual === undefined
        ? t('nothing was measured')
        : t('measured {value}', {
            value: formatMetric({ key: r.target.metric, value: r.actual }, language),
          });
    const scenario = scenarioTitle(r.scenarioId);
    if (r.status === 'not_run' || r.status === 'not_applicable') continue;
    items.push({
      id: evidenceId.requirement(r.requirementId, r.scenarioId),
      kind: 'requirement_check',
      label: `${label} (${scenario})`,
      text: t('{label}, {scenario}: needs {wanted}, {measured}.', {
        label,
        scenario,
        wanted,
        measured,
      }),
      scenarioId: r.scenarioId,
      status: r.status,
      ...(r.actual === undefined ? {} : { value: r.actual, unit: METRICS[r.target.metric].unit }),
    });
  }

  for (const rule of rules) {
    items.push({
      id: evidenceId.rule(rule.ruleId),
      kind: 'structural_check',
      label: message(rule.title),
      text: `${message(rule.title)}: ${message(rule.message)}`,
      status: rule.status === 'warn' ? 'info' : rule.status,
      ...(rule.componentIds.length === 1 ? { componentId: rule.componentIds[0] } : {}),
    });
  }

  for (const run of runs) {
    const title = scenarioTitle(run.scenarioId);
    const push = (id: string, metric: (typeof run.systemMetrics)[number], componentId?: string) => {
      const { unit } = METRICS[metric.key];
      const label = t(METRICS[metric.key].label);
      const subject = componentId ? `${nameOf(componentId)}, ${label.toLocaleLowerCase()}` : label;
      items.push({
        id,
        kind: 'simulation_metric',
        label: `${subject} (${title})`,
        text: `${subject}, ${title}: ${formatMetric(metric, language)}.`,
        value: metric.value,
        unit,
        scenarioId: run.scenarioId,
        status: 'info',
        ...(componentId ? { componentId } : {}),
      });
    };
    for (const m of run.systemMetrics) push(evidenceId.metric(run.scenarioId, m.key), m);
    for (const c of run.componentMetrics) {
      for (const m of c.metrics) {
        push(evidenceId.component(run.scenarioId, c.componentId, m.key), m, c.componentId);
      }
    }
    run.diagnostics.forEach((d, i) => {
      items.push({
        id: evidenceId.diagnostic(run.scenarioId, i),
        kind: 'simulation_diagnostic',
        label: `${t('Simulator note')} (${title})`,
        text: message(d.message),
        scenarioId: run.scenarioId,
        status: 'info',
        ...(d.componentId ? { componentId: d.componentId } : {}),
      });
    });
  }

  for (const item of pack.rubric.items) {
    items.push({
      id: evidenceId.rubric(item.id),
      kind: 'rubric_item',
      label: item.title,
      text: item.strongAnswer,
      status: 'info',
    });
  }
  for (const q of pack.challenge.questions) {
    const answer = answers[q.id]?.trim();
    if (!answer) continue;
    items.push({
      id: evidenceId.answer(q.id),
      kind: 'learner_answer',
      label: t('Your answer: {question}', { question: q.prompt }),
      text: answer,
      status: 'info',
    });
  }
  return items;
}
