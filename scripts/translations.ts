// Adds and checks languages. See docs/translating/README.md.
//
//   pnpm translations                      checks every language and shows its progress
//   pnpm translations check <code>         also lists what is missing in one language
//   pnpm translations new <code> "<name>" "<English name>"
//   pnpm translations sync <code>          adds new texts and removes unused ones
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Forms, Texts } from '../packages/domain/src/index.ts';
import {
  TRANSLATIONS,
  checkLanguage,
  findSources,
  languageCodes,
  pluralForms,
  readJson,
  readTexts,
} from './translation-sources.ts';

const [command = 'check', code, name, englishName] = process.argv.slice(2);
const sources = findSources();
const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};
const write = (path: string, data: unknown) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
};

/**
 * Writes every file with all texts in order. Texts without a translation get an empty one, and a
 * text that moved to another file keeps its translation.
 */
function sync(language: string): void {
  const { locale } = readJson(join(TRANSLATIONS, language, 'language.json')) as { locale: string };
  const old = Object.fromEntries(
    [...sources.keys()].flatMap((file) => Object.entries(readTexts(language, file))),
  );
  const used = new Set([...sources.values()].flatMap((texts) => [...texts.keys()]));
  for (const text of Object.keys(old)) {
    if (!used.has(text)) console.log(`removed: ${JSON.stringify(text)}`);
  }
  for (const [file, texts] of sources) {
    const next: Texts = {};
    for (const [text, { one }] of texts) {
      const empty = (): Forms => Object.fromEntries(pluralForms(locale).map((f) => [f, '']));
      next[text] = old[text] ?? (one === undefined ? '' : empty());
    }
    write(join(TRANSLATIONS, language, `${file}.json`), next);
  }
}

if (command === 'new') {
  if (!code || !name || !englishName) {
    stop(
      'Usage: pnpm translations new <code> "<name>" "<English name>"\nExample: pnpm translations new de "Deutsch" "German"',
    );
  }
  if (languageCodes().includes(code)) stop(`content/translations/${code} already exists.`);
  if (!/^[a-z]{2,3}(-[a-z0-9]+)?$/.test(code) || code === 'en') {
    stop(`"${code}" must be a language code in lower case, such as "de" or "pt-br".`);
  }
  const [locale] = Intl.getCanonicalLocales(code);
  const parts = new Intl.NumberFormat(locale).formatToParts(1234567.5);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const numbers = { group: part('group'), decimal: part('decimal') };
  const info = { name, englishName, locale, numbers, reviewed: false };
  write(join(TRANSLATIONS, code, 'language.json'), info);
  sync(code);
  console.log(`Created content/translations/${code}.

Next:
1. Read docs/translating/README.md.
2. Translate interface.json first. Everything you leave empty stays English.
3. Run: pnpm dev, and open /${code}/`);
} else if (command === 'sync') {
  if (!existsSync(join(TRANSLATIONS, code ?? '', 'language.json')) || !code) {
    stop('Usage: pnpm translations sync <code>');
  }
  sync(code);
} else if (command === 'check') {
  let failed = false;
  for (const language of code ? [code] : languageCodes()) {
    const { errors, warnings, total, missing, unused } = checkLanguage(language, sources);
    const open = [...missing.values()].flat().length;
    const old = [...unused.values()].flat().length;
    const share = Math.floor(((total - open) / total) * 100);
    console.log(
      `${errors.length > 0 ? '✖' : '✔'} ${language}: ${share}% translated, ${open} missing, ${old} no longer used`,
    );
    for (const e of errors) console.error(`  error: ${e}`);
    for (const w of warnings) console.log(`  look at: ${w}`);
    if (code) {
      for (const [file, texts] of missing) {
        console.log(`  missing in ${file}.json:`);
        for (const text of texts) console.log(`    ${JSON.stringify(text)}`);
      }
    }
    if (old > 0) console.log(`  Run: pnpm translations sync ${language}`);
    failed ||= errors.length > 0;
  }
  process.exit(failed ? 1 : 0);
} else {
  stop(`Unknown command "${command}". Use check, new or sync.`);
}
