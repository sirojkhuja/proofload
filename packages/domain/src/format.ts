import { METRICS, type Metric } from './evidence.ts';
import { ENGLISH, type Language } from './language.ts';

/** The one place that turns a measurement into text, so the UI and the review always agree. */
export function formatMetric(
  { key, value }: Metric,
  { number, t }: Pick<Language, 'number' | 't'> = ENGLISH,
): string {
  const { unit } = METRICS[key];
  if (unit === '%') {
    // 99.96% must not be shown as 100%.
    const rounded = value < 100 && value > 99.9 ? Math.floor(value * 100) / 100 : value;
    return `${number(rounded, rounded > 99 && rounded < 100 ? 2 : 1)}%`;
  }
  if (unit === 'ms') return t('{n} ms', { n: number(value, value < 10 ? 1 : 0) });
  if (unit === '/s') return t('{n}/s', { n: number(value, 0) });
  return number(value, 0);
}
