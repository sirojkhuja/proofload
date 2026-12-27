/** Fields that code reads or that learners never see. Everything else that is text can be translated. */
const NOT_TEXT: ReadonlySet<string> = new Set([
  'affectedComponentIds',
  'answers',
  'category',
  'challenges',
  'client',
  'confidence',
  'connectionSettings',
  'cost',
  'design',
  'difficulty',
  'evidence',
  'evidenceRefs',
  'expected',
  'failure',
  'faults',
  'flawed',
  'given',
  'id',
  'initial',
  'kind',
  'metric',
  'onlyWith',
  'operator',
  'overrides',
  'param',
  'reason',
  'role',
  'rubricItemId',
  'rubricItemIds',
  'run',
  'scenario',
  'scenarios',
  'severity',
  'solutions',
  'start',
  'status',
  'value',
  'version',
  'when',
]);

function map(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === 'string') return change(value);
  if (Array.isArray(value)) return value.map((v) => map(v, change));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => {
      // Designs keep the English names of components, so they can be shown in every language.
      const keep = typeof inner === 'string' ? NOT_TEXT.has(key) : isCode(key, inner);
      return [key, keep || (key === 'label' && 'kind' in value) ? inner : map(inner, change)];
    }),
  );
}
/** Lists of ids in challenge.json, and of whole files in a loaded challenge. */
const FILES: ReadonlySet<string> = new Set(['flawed', 'scenarios', 'solutions']);
const isCode = (key: string, inner: unknown): boolean =>
  NOT_TEXT.has(key) &&
  !(FILES.has(key) && Array.isArray(inner) && inner.some((v) => typeof v === 'object'));

/** Copies content with its text translated. Ids, settings and designs stay as they are. */
export const localize = <T>(content: T, t: (text: string) => string): T => map(content, t) as T;

/** Every text in a content file that a learner can see. */
export function textsIn(content: unknown): string[] {
  const found = new Set<string>();
  map(content, (text) => {
    found.add(text);
    return text;
  });
  return [...found];
}
