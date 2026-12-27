import { describe, expect, it } from 'vitest';
import { textsIn } from '../packages/challenge-schema/src/index.ts';
import { checkLanguage, findSources, languageCodes } from './translation-sources.ts';

const sources = findSources();

describe('translations', () => {
  it('finds texts in code, data and content', () => {
    const has = (file: string, text: string) => sources.get(file)?.has(text);
    expect(has('interface', 'Go to the tests')).toBe(true);
    expect(has('interface', '<b>{cost} of {budget}</b> points, over budget')).toBe(true);
    expect(sources.get('interface')?.get('{n} points')).toEqual({ one: '{n} point' });
    expect(has('interface', 'Successful requests')).toBe(true);
    expect(has('components', 'Link service')).toBe(true);
    expect(has('challenges/live-scores', 'Look at the queries')).toBe(true);
  });

  it('takes no ids or settings from content', () => {
    const content = {
      id: 'one',
      title: 'Title',
      design: { name: 'Hidden' },
      components: [{ kind: 'cache', label: 'Cache', options: [{ value: 'off', label: 'Off' }] }],
      scenarios: ['peak'],
      faults: [{ type: 'down', targetKind: 'database' }],
    };
    expect(textsIn(content)).toEqual(['Title', 'Off']);
    // A loaded challenge holds the scenarios themselves.
    expect(textsIn({ scenarios: [{ id: 'peak', title: 'Peak' }] })).toEqual(['Peak']);
  });

  // Missing texts are fine, because they stay English. Mistakes are not.
  it.each(languageCodes())('%s has no mistakes', (code) => {
    expect(checkLanguage(code, sources).errors).toEqual([]);
  });
});
