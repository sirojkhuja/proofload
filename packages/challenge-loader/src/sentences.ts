import { TRAFFIC_MESSAGES } from '@proofload/challenge-schema';
import { createLanguage } from '@proofload/domain';
import { RULE_MESSAGES } from '@proofload/evaluator';
import { ADAPTER_MESSAGES, ENGINE_MESSAGES } from '@proofload/simulator-adapter';
import type { Evaluation } from './verify.ts';

const MARK = '✓';
const known = [...RULE_MESSAGES, ...ENGINE_MESSAGES, ...ADAPTER_MESSAGES, ...TRAFFIC_MESSAGES];
const marked = createLanguage('en');
marked.add(Object.fromEntries(known.map((text) => [text, MARK + text])), 'sentences');

/** Sentences that no translation can cover, because the lists of messages do not have them. */
export function unknownSentences({ rules, runs }: Pick<Evaluation, 'rules' | 'runs'>): string[] {
  const sentences = [
    ...rules.flatMap((r) => [r.title, r.message]),
    ...runs.flatMap((r) => [
      ...r.diagnostics.map((d) => d.message),
      ...r.assumptions,
      ...r.limitations,
    ]),
  ];
  return [...new Set(sentences)].filter((s) => !marked.message(s).startsWith(MARK));
}
