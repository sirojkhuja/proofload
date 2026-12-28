import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createLanguage, type Texts } from '../../packages/domain/src/language.ts';

/** Pages that get their own HTML file, so links work and search engines see a title. */
export interface Page {
  path: string;
  title: string;
  description: string;
}
export interface SiteLanguage {
  /** The first part of the address. Empty for English. */
  prefix: string;
  locale: string;
  pages: Page[];
}

const root = join(import.meta.dirname, '../../content');
const read = (...path: string[]) => JSON.parse(readFileSync(join(root, ...path), 'utf8'));

function pagesIn(t: (text: string) => string): Page[] {
  return [
    {
      path: '',
      title: t('Proofload: learn system design by testing it'),
      description: t(
        'Build an architecture, run traffic through it, see what breaks and defend your choices. Free and open source.',
      ),
    },
    {
      path: 'playground/',
      title: `${t('System design playground')} | Proofload`,
      description: t(
        'Draw any system from 16 components, send traffic through it, break parts of it and share it with a link. No account needed.',
      ),
    },
    {
      path: 'progress/',
      title: `${t('My progress')} | Proofload`,
      description: t(
        'See which challenges you passed and which lessons you finished, and take your work to another device.',
      ),
    },
    {
      path: 'account/',
      title: `${t('Account')} | Proofload`,
      description: t('Sign in to keep your work the same on every device. An account is optional.'),
    },
    {
      path: 'privacy/',
      title: `${t('Privacy')} | Proofload`,
      description: t('What Proofload stores about you, where, and how to delete it.'),
    },
    ...readdirSync(join(root, 'challenges')).map((id) => {
      const c = read('challenges', id, 'challenge.json');
      return {
        path: `challenges/${id}/`,
        title: `${t(c.title)} | Proofload`,
        description: t(c.summary),
      };
    }),
    ...readdirSync(join(root, 'lessons')).map((file) => {
      const l = read('lessons', file);
      return {
        path: `lessons/${l.id}/`,
        title: `${t(l.title)} | Proofload`,
        description: t(l.summary),
      };
    }),
  ];
}

function translated(code: string): SiteLanguage {
  const { locale } = read('translations', code, 'language.json') as { locale: string };
  const language = createLanguage(locale);
  for (const file of ['interface.json', 'catalogue.json']) {
    if (existsSync(join(root, 'translations', code, file))) {
      language.add(read('translations', code, file) as Texts);
    }
  }
  return { prefix: `${code}/`, locale, pages: pagesIn(language.t) };
}

/** English, and one entry for every folder in content/translations. */
export const siteLanguages: SiteLanguage[] = [
  { prefix: '', locale: 'en', pages: pagesIn((text) => text) },
  ...readdirSync(join(root, 'translations'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => translated(d.name)),
];
