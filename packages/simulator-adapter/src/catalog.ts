import upstream from '../vendor/loadsketch/UPSTREAM.json' with { type: 'json' };
import { KINDS } from '../vendor/loadsketch/schema/kinds.ts';
import type { ParamValue } from '@proofload/domain';

export const ENGINE_VERSION = `loadsketch-${upstream.version}+${upstream.commit.slice(0, 7)}`;

export const isKnownKind = (kind: string): boolean => Object.hasOwn(KINDS, kind);

/** Explains why the engine cannot accept this setting, or returns null. */
export function paramProblem(kind: string, param: string, value: ParamValue): string | null {
  if (!isKnownKind(kind)) return `unknown component "${kind}"`;
  const params = KINDS[kind].params;
  if (!Object.hasOwn(params, param)) return `"${kind}" has no setting "${param}"`;
  const spec = params[param];
  if (spec.type === 'enum') {
    return spec.options.some((o) => o.value === value) ? null : `unknown option "${String(value)}"`;
  }
  if (spec.type === 'dist') {
    const mean = typeof value === 'object' ? value.mean : value;
    return typeof mean === 'number' && mean >= 0 && mean <= spec.max ? null : 'out of range';
  }
  if (typeof value !== 'number') return 'must be a number';
  if (spec.type === 'int' && !Number.isInteger(value)) return 'must be a whole number';
  const [min, max] = spec.type === 'ratio' ? [0, 1] : [spec.min, spec.max];
  return value >= min && value <= max ? null : `must be between ${min} and ${max}`;
}

/** What the engine uses when a design leaves a setting out. Times are given as their average. */
export function engineDefault(kind: string, param: string): number | string | undefined {
  if (!isKnownKind(kind) || !Object.hasOwn(KINDS[kind].params, param)) return undefined;
  const spec = KINDS[kind].params[param];
  return spec.type === 'dist' ? spec.default.mean : spec.default;
}
