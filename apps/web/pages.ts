import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Pages that get their own HTML file, so links work and search engines see a title. */
export interface Page {
  path: string;
  title: string;
  description: string;
}

const content = join(import.meta.dirname, '../../content/challenges');

export const pages: Page[] = [
  {
    path: '',
    title: 'Proofload: learn system design by testing it',
    description:
      'Build an architecture, run traffic through it, see what breaks and defend your choices. Free and open source.',
  },
  {
    path: 'playground/',
    title: 'System design playground | Proofload',
    description:
      'Draw any system from 16 components, send traffic through it, break parts of it and share it with a link. No account needed.',
  },
  ...readdirSync(content).map((id) => {
    const c = JSON.parse(readFileSync(join(content, id, 'challenge.json'), 'utf8'));
    return {
      path: `challenges/${id}/`,
      title: `${c.title} | Proofload`,
      description: c.summary as string,
    };
  }),
];
