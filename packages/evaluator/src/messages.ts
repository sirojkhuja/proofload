import { RULES } from './rules.ts';

/** Every sentence that a rule can say, with placeholders. Translations use these as their keys. */
export const RULE_MESSAGES: string[] = [
  ...RULES.flatMap((r) => [r.title, r.passed]),
  '{setting} on {name} must be a whole number from {min} to {max}.',
  'Choose a valid option for "{setting}" on {name}.',
  'No read path connects the users to a place that stores data.',
  'No write path connects the users to a place that stores data.',
  'No read path connects {name} to a place that stores data.',
  'No write path connects {name} to a place that stores data.',
  '{name} is not available in this challenge.',
  'Use at most {max} × {name}. You have {count}.',
  '{name} is missing from the diagram.',
  '{name} is not part of this challenge.',
  '"{setting}" on {name} is fixed in this challenge.',
  '"{setting}" cannot be set between {from} and {to}.',
  '{name} is read, but nothing writes to it, so it stays empty.',
  'The design uses {cost} points. The budget is {budget}.',
  '{name} receives no requests.',
  '{name} receives only writes. Route reads to it so it can serve them.',
  '{name} has one instance, so one crash stops it.',
];
