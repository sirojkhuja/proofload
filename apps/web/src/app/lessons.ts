import type { Lesson } from '@proofload/challenge-schema';

const files = import.meta.glob<Lesson>('../../../../content/lessons/*.json', {
  eager: true,
  import: 'default',
});
/** In reading order. Unit tests validate the files and measure their numbers again. */
export const lessons: Lesson[] = Object.values(files).toSorted((a, b) => a.order - b.order);
