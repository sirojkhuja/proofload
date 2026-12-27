/** Plural forms by the names that `Intl.PluralRules` uses, such as `one`, `few` and `many`. */
export type Forms = Partial<Record<Intl.LDMLPluralRule, string>>;
/** English text to its translation. An empty translation counts as missing. */
export type Texts = Record<string, string | Forms>;
export type Vars = Record<string, string | number>;

export interface Language {
  /** A BCP 47 code, such as `en` or `pt-BR`. */
  locale: string;
  /** Numbers such as 1.5 are written as 1,5. */
  decimalComma: boolean;
  /** Translates interface or content text. Text without a translation stays English. */
  t: (text: string, vars?: Vars) => string;
  /** Chooses the right form for `n`. The translation is stored under the `other` text. */
  plural: (n: number, one: string, other: string, vars?: Vars) => string;
  /** Translates finished English sentences from the rules or the simulator. */
  message: (text: string) => string;
  number: (value: number, digits?: number) => string;
  /** Puts values into the `{places}` of a text. */
  fill: (text: string, vars?: Vars) => string;
  /**
   * Adds translations, for example when a page needs more of them. `sentences` are also found by
   * `message`, which compares finished text with their placeholders.
   */
  add: (texts: Texts, kind?: 'sentences') => void;
}

const PLACE = /\{(\w+)\}/g;
/** `Test@@step` is the text "Test" with a note for translators. */
const plain = (text: string): string => text.split('@@')[0];
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface Pattern {
  regex: RegExp;
  names: string[];
  text: string;
}
function toPattern(text: string): Pattern {
  const names = [...text.matchAll(PLACE)].map((m) => m[1]);
  const source = plain(text)
    .split(/\{\w+\}/)
    .map(escape)
    .join('(.+?)');
  // Another sentence can follow a full sentence, but not a title or a part of a sentence.
  const end = /[.?!]$/.test(text) ? '(?= |$)' : '$';
  return { regex: new RegExp(`^${source}${end}`), names, text };
}

/** How a language writes 1,234.5. Some browsers do not know this for every language. */
export interface Separators {
  group: string;
  decimal: string;
}

export function createLanguage(locale: string, separators?: Separators): Language {
  const texts = new Map<string, string | Forms>();
  const patterns: Pattern[] = [];
  const plurals = new Intl.PluralRules(locale);

  const number = (value: number, digits = 3) => {
    const own = separators || locale === 'en' ? 'en-US' : locale;
    const text = value.toLocaleString(own, { maximumFractionDigits: digits });
    if (!separators) return text;
    return text.replace(/[,.]/g, (c) => (c === ',' ? separators.group : separators.decimal));
  };
  const fill = (text: string, vars: Vars = {}) =>
    text.replace(PLACE, (place, name: string) => {
      const value = Object.hasOwn(vars, name) ? vars[name] : place;
      return typeof value === 'number' ? number(value) : value;
    });
  const t = (text: string, vars?: Vars) => {
    const found = texts.get(text);
    return fill((typeof found === 'string' && found) || plain(text), vars);
  };

  /** A name, a number or another sentence inside a sentence. */
  const part = (text: string): string => {
    const [, digits, percent] = /^(\d[\d,]*(?:\.\d+)?)(%?)$/.exec(text) ?? [];
    return digits ? number(Number(digits.replaceAll(',', ''))) + percent : message(text);
  };
  const sentences = (text: string): string | null => {
    if (text === '') return '';
    const found = patterns
      .flatMap((p) => {
        const match = p.regex.exec(text);
        return match ? [{ ...p, match }] : [];
      })
      // The shortest match cannot run into the next sentence.
      .toSorted((a, b) => a.match[0].length - b.match[0].length || a.names.length - b.names.length);
    for (const { match, names, text: source } of found) {
      const [whole, ...values] = match;
      // A pattern such as "{a} {b}" would match anything, also itself.
      if (values.includes(text)) continue;
      const rest = sentences(text.slice(whole.length).trimStart());
      if (rest === null) continue;
      const vars = Object.fromEntries(names.map((name, i) => [name, part(values[i])]));
      return [t(source, vars), rest].filter(Boolean).join(' ');
    }
    return null;
  };
  const message = (text: string): string => {
    if (texts.size === 0) return text;
    return texts.has(text) ? t(text) : (sentences(text) ?? text);
  };

  return {
    locale,
    decimalComma: number(1.5).includes(','),
    t,
    plural: (n, one, other, vars) => {
      const found = texts.get(other);
      const form =
        typeof found === 'object' ? found[plurals.select(n)] || found.other : found || undefined;
      return fill(form ?? plain(n === 1 ? one : other), { n, ...vars });
    },
    message,
    number,
    fill,
    add: (more, kind) => {
      for (const [key, value] of Object.entries(more)) {
        if (!value || texts.has(key)) continue;
        texts.set(key, value);
        if (kind === 'sentences') patterns.push(toPattern(key));
      }
    },
  };
}

export const ENGLISH: Language = createLanguage('en');
