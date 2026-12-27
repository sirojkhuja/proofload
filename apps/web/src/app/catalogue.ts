import { localize, type Challenge } from '@proofload/challenge-schema';
import { t } from './language.ts';

/** Only the challenge.json files, so the home page stays small. CI validates them. */
const files = import.meta.glob<Challenge>('../../../../content/challenges/*/challenge.json', {
  eager: true,
  import: 'default',
});
const LEVELS: Challenge['difficulty'][] = ['beginner', 'intermediate', 'advanced'];
/** Easiest first, so a new learner can start at the top. */
export const catalogue: Challenge[] = Object.values(files)
  .toSorted(
    (a, b) =>
      LEVELS.indexOf(a.difficulty) - LEVELS.indexOf(b.difficulty) ||
      a.estimatedMinutes - b.estimatedMinutes ||
      a.title.localeCompare(b.title),
  )
  .map((c) => localize(c, t));
