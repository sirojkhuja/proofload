import {
  componentName,
  createLanguage,
  formatMetric,
  type Component,
  type Metric,
  type Separators,
  type Texts,
} from '@proofload/domain';

/** `language.json` in a translation folder. The folder name is the first part of the address. */
export interface LanguageInfo {
  /** In the language itself, such as "Русский". */
  name: string;
  /** In English, such as "Russian". The AI reviewer is asked to write in it. */
  englishName: string;
  /** For dates, numbers and plural forms, such as "pt-BR". */
  locale: string;
  /** Left out, the browser decides how to write numbers. */
  numbers?: Separators;
  /** Whether a person who knows the language and the topic has read the whole translation. */
  reviewed: boolean;
}

// Every folder in content/translations is a language. Nothing here lists them.
const infos = import.meta.glob<LanguageInfo>('../../../../content/translations/*/language.json', {
  eager: true,
  import: 'default',
});
const files = import.meta.glob<Texts>(
  ['../../../../content/translations/*/**/*.json', '!**/language.json'],
  { import: 'default' },
);
const folder = (code: string) => `../../../../content/translations/${code}`;

/** The font draws the Uzbek ʻ with a gap. Its quotation mark has the same shape. */
const forFont = <T>(data: T): T => JSON.parse(JSON.stringify(data).replaceAll('ʻ', '‘')) as T;

const english: LanguageInfo = {
  name: 'English',
  englishName: 'English',
  locale: 'en',
  reviewed: true,
};
export const languages: { code: string; info: LanguageInfo }[] = [
  { code: 'en', info: english },
  ...Object.entries(infos).map(([path, info]) => ({
    code: path.split('/').at(-2)!,
    info: forFont(info),
  })),
];

/** The path of this page after the address of the site, such as `ru/playground/`. */
const inSite = window.location.pathname.slice(import.meta.env.BASE_URL.length);
const first = inSite.split('/')[0];
/** Set by the address, so it never changes while the page is open. */
export const current = languages.find((l) => l.code === first && l.code !== 'en') ?? languages[0];
export const isEnglish = current.code === 'en';
/** What comes before every path in this language. */
export const languagePrefix = (code: string): string => (code === 'en' ? '' : `${code}/`);

const language = createLanguage(current.info.locale, current.info.numbers);
export { language };
export const { t, plural, message, number, fill } = language;

/** The name of a component as the learner sees it. Designs keep the English names. */
export const nameOf = (component: Pick<Component, 'id' | 'label'>): string =>
  t(componentName(component));
export const showMetric = (metric: Metric): string => formatMetric(metric, language);

const loading = new Map<string, Promise<void>>();
/** Loads translation files, such as `components`. Text that cannot be loaded stays English. */
export function loadTexts(...names: string[]): Promise<void> {
  const key = names.join();
  const known = loading.get(key);
  if (known) return known;
  const load = async (name: string) => {
    const file = files[`${folder(current.code)}/${name}.json`];
    if (!file) return;
    try {
      language.add(forFont(await file()), name === 'simulator' ? 'sentences' : undefined);
    } catch (error) {
      console.warn(`The translation "${name}" could not be loaded`, error);
    }
  };
  const all = Promise.all(names.map(load)).then(() => {});
  loading.set(key, all);
  return all;
}
