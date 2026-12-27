// Finds every text that can be translated, and reads and checks the translation folders.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { REVIEW_ERRORS } from '../packages/ai-review/src/index.ts';
import { TRAFFIC_MESSAGES, textsIn } from '../packages/challenge-schema/src/index.ts';
import {
  METRICS,
  componentName,
  type Component,
  type Texts,
} from '../packages/domain/src/index.ts';
import { RULE_MESSAGES } from '../packages/evaluator/src/index.ts';
import { ADAPTER_MESSAGES, ENGINE_MESSAGES } from '../packages/simulator-adapter/src/index.ts';

export const ROOT = join(import.meta.dirname, '..');
export const TRANSLATIONS = join(ROOT, 'content', 'translations');

/** Texts by translation file, such as `challenges/news-feed`. Plural texts have two English forms. */
export type Sources = Map<string, Map<string, { one?: string }>>;

export const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const jsonFiles = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replaceAll('\\', '/'))
    .toSorted();

const STRING = String.raw`('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")`;
/** `t('…')` and `rich('…')`, also with a condition: `rich(a ? '…' : '…')`. */
const CALL = new RegExp(
  String.raw`\b(?:t|rich)\(\s*(?:[^'"()]*\?\s*${STRING}\s*:\s*)?${STRING}`,
  'g',
);
const PLURAL = new RegExp(String.raw`\bplural\(\s*[^'"]*?,\s*${STRING},\s*${STRING}`, 'g');
const unquote = (literal: string): string =>
  literal.slice(1, -1).replace(/\\(.)/g, (_all, c: string) => (c === 'n' ? '\n' : c));

/** Texts in code are always written as plain strings in these calls, so a search finds them all. */
function textsInCode(code: string): [string, { one?: string }][] {
  return [
    ...[...code.matchAll(CALL)].flatMap(([, first, second]) =>
      [first, second].flatMap((s): [string, object][] => (s ? [[unquote(s), {}]] : [])),
    ),
    ...[...code.matchAll(PLURAL)].map(([, one, other]): [string, { one: string }] => [
      unquote(other),
      { one: unquote(one) },
    ]),
  ];
}

const componentNames = (content: unknown): string[] => {
  if (Array.isArray(content)) return content.flatMap(componentNames);
  if (!content || typeof content !== 'object') return [];
  const own = 'kind' in content && 'label' in content ? [componentName(content as Component)] : [];
  return [...own, ...Object.values(content).flatMap(componentNames)];
};

export function findSources(): Sources {
  const sources: Sources = new Map();
  const taken = new Set<string>();
  /** A text belongs to the first file that has it, so nobody translates it twice. */
  const add = (file: string, texts: [string, { one?: string }][]) => {
    const entries = sources.get(file) ?? new Map<string, { one?: string }>();
    for (const [text, forms] of texts) {
      if (taken.has(text)) continue;
      taken.add(text);
      entries.set(text, forms);
    }
    sources.set(file, entries);
  };
  const simple = (texts: string[]) => texts.map((t): [string, object] => [t, {}]);

  const web = join(ROOT, 'apps/web');
  const code = [
    ...readdirSync(join(web, 'src'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f))
      .toSorted()
      .map((f) => join(web, 'src', f)),
    join(web, 'pages.ts'),
    join(ROOT, 'packages/domain/src/format.ts'),
    join(ROOT, 'packages/evaluator/src/registry.ts'),
  ];
  for (const file of code) add('interface', textsInCode(readFileSync(file, 'utf8')));
  add('interface', simple(Object.values(METRICS).flatMap((m) => [m.label, m.definition])));
  add('interface', simple(Object.values(REVIEW_ERRORS)));

  const content = join(ROOT, 'content');
  const challenges = readdirSync(join(content, 'challenges')).toSorted();
  const lessons = jsonFiles(join(content, 'lessons'));
  const challengeFile = (id: string) =>
    readJson(join(content, 'challenges', id, 'challenge.json')) as {
      title: string;
      summary: string;
      topics: string[];
      components: unknown;
    };
  for (const id of challenges) {
    const { title, summary, topics } = challengeFile(id);
    add('catalogue', simple([title, summary, ...topics]));
  }
  for (const file of lessons) {
    const { title, summary } = readJson(join(content, 'lessons', file)) as Record<string, string>;
    add('catalogue', simple([title, summary]));
  }

  const playground = readJson(join(content, 'playground', 'playground.json')) as {
    examples: { design: { name: string } }[];
  };
  // Components are shared, so the same setting has the same name in every challenge.
  add('components', simple([...componentNames(playground), ...textsIn(playground)]));
  add('components', simple(playground.examples.map((e) => e.design.name)));
  for (const id of challenges) {
    const folder = join(content, 'challenges', id);
    for (const file of jsonFiles(folder)) {
      if (!file.startsWith('flawed/')) {
        add('components', simple(componentNames(readJson(join(folder, file)))));
      }
    }
    add('components', simple(textsIn(challengeFile(id).components)));
  }

  add('simulator', simple([...RULE_MESSAGES, ...ENGINE_MESSAGES]));
  add('simulator', simple([...ADAPTER_MESSAGES, ...TRAFFIC_MESSAGES]));

  // Each page loads only its own file, so a text on several pages goes into a file they all load.
  const own = new Map<string, string[]>();
  for (const id of challenges) {
    const folder = join(content, 'challenges', id);
    const texts = ['challenge.json', ...jsonFiles(folder)].flatMap((file) =>
      textsIn(readJson(join(folder, file))),
    );
    own.set(`challenges/${id}`, [...new Set(texts)]);
  }
  for (const file of lessons) {
    const lesson = readJson(join(content, 'lessons', file));
    own.set(`lessons/${file.replace('.json', '')}`, textsIn(lesson));
  }
  const all = [...own.values()].flat();
  add('shared', simple(all.filter((text, i) => all.indexOf(text) !== i)));
  for (const [file, texts] of own) add(file, simple(texts));
  return sources;
}

export const languageCodes = (): string[] =>
  existsSync(TRANSLATIONS)
    ? readdirSync(TRANSLATIONS, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .toSorted()
    : [];

export const readTexts = (code: string, file: string): Texts => {
  const path = join(TRANSLATIONS, code, `${file}.json`);
  return existsSync(path) ? (readJson(path) as Texts) : {};
};

/** The plural forms a language uses, such as one, few, many and other in Russian. */
export const pluralForms = (locale: string): Intl.LDMLPluralRule[] =>
  new Intl.PluralRules(locale).resolvedOptions().pluralCategories;

const places = (text: string): string =>
  [...text.matchAll(/\{\w+\}|<\/?\w+>/g)]
    .map((m) => m[0])
    .toSorted()
    .join(' ');
/** The digits of every number, so 1,234.5 and 1 234,5 are equal. */
const numbers = (text: string): string =>
  [...text.replace(/\{\w+\}/g, '').matchAll(/\d+(?:[.,\s]\d+)*/g)]
    .map((m) => m[0].replace(/\D/g, ''))
    .toSorted()
    .join(' ');

export interface Report {
  /** These break the page or show something wrong. */
  errors: string[];
  /** These deserve a look, but can be right. */
  warnings: string[];
  total: number;
  missing: Map<string, string[]>;
  unused: Map<string, string[]>;
}

export function checkLanguage(code: string, sources: Sources): Report {
  const report: Report = {
    errors: [],
    warnings: [],
    total: 0,
    missing: new Map(),
    unused: new Map(),
  };
  const folder = join(TRANSLATIONS, code);
  const infoPath = join(folder, 'language.json');
  let forms: Intl.LDMLPluralRule[] = [];
  if (code === 'en' || !/^[a-z]{2,3}(-[a-z0-9]+)?$/.test(code)) {
    report.errors.push(`"${code}" must be a language code in lower case, such as "de" or "pt-br"`);
  }
  if (!existsSync(infoPath)) report.errors.push('language.json is missing');
  else {
    const info = readJson(infoPath) as Record<string, unknown>;
    for (const key of ['name', 'englishName', 'locale']) {
      if (typeof info[key] !== 'string' || !info[key]) report.errors.push(`language.json: ${key}`);
    }
    if (typeof info.reviewed !== 'boolean') report.errors.push('language.json: reviewed');
    try {
      forms = pluralForms(String(info.locale));
      if (Intl.PluralRules.supportedLocalesOf(String(info.locale)).length === 0) {
        report.warnings.push(`language.json: no number and plural rules for "${info.locale}"`);
      }
    } catch {
      report.errors.push(`language.json: "${String(info.locale)}" is not a valid locale`);
    }
  }
  for (const file of existsSync(folder) ? jsonFiles(folder) : []) {
    const name = file.replace('.json', '');
    if (name !== 'language' && !sources.has(name)) report.errors.push(`${file}: unknown file`);
  }

  for (const [file, texts] of sources) {
    const translated = readTexts(code, file);
    report.total += texts.size;
    const unused = Object.keys(translated).filter((key) => !texts.has(key));
    if (unused.length > 0) report.unused.set(file, unused);
    const missing: string[] = [];
    for (const [text, { one }] of texts) {
      const value = translated[text];
      const values = typeof value === 'object' ? Object.values(value) : [value];
      if (!value || values.some((v) => !v)) {
        missing.push(text);
        continue;
      }
      const where = `${file}.json: "${text.slice(0, 60)}"`;
      if (typeof value === 'object') {
        if (one === undefined) report.errors.push(`${where} must be one text, not several forms`);
        const lacking = forms.filter((f) => f !== 'other' && !value[f]);
        if (!value.other && !value.many) lacking.push('other');
        if (lacking.length > 0)
          report.errors.push(`${where} needs the forms: ${lacking.join(', ')}`);
      }
      for (const v of values) {
        if (places(v!) !== places(text)) {
          report.errors.push(`${where} must keep exactly: ${places(text) || 'no placeholders'}`);
        } else if (numbers(v!) !== numbers(text)) {
          report.warnings.push(`${where} has other numbers: ${numbers(text)} / ${numbers(v!)}`);
        }
      }
    }
    if (missing.length > 0) report.missing.set(file, missing);
  }
  return report;
}
