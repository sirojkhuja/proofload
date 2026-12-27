import type { Traffic } from '@proofload/challenge-schema';
import { t } from '../app/language.ts';

/** The numbers a learner can choose for a playground test. */
export const FIELDS: { key: NumberKey; label: string; help: string; min: number; max: number }[] = [
  {
    key: 'rps',
    label: t('Requests per second'),
    help: t('From all users together.'),
    min: 1,
    max: 100_000,
  },
  {
    key: 'readPercent',
    label: t('Reads (%)'),
    help: t('The rest are writes, which change data.'),
    min: 0,
    max: 100,
  },
  {
    key: 'clientTimeoutMs',
    label: t('Users wait at most (ms)'),
    help: t('A request that takes longer counts as failed.'),
    min: 10,
    max: 60_000,
  },
  {
    key: 'durationS',
    label: t('Length of the test (s)'),
    help: t('Simulated time. A test runs much faster than this.'),
    min: 10,
    max: 120,
  },
  {
    key: 'spike',
    label: t('Traffic peak (times normal)'),
    help: t('Lasts for a third of the test. 1 means no peak.'),
    min: 1,
    max: 100,
  },
];
type NumberKey = 'rps' | 'readPercent' | 'clientTimeoutMs' | 'durationS' | 'spike';

export const FAILURES: Record<NonNullable<Traffic['failure']>['type'], string> = {
  down: t('It stops working'),
  'one-down': t('One instance stops working'),
  slow: t('It becomes 20 times slower'),
};
