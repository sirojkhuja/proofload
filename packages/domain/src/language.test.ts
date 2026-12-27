import { describe, expect, it } from 'vitest';
import { ENGLISH, createLanguage, formatMetric } from './index.ts';

const russian = () => {
  const language = createLanguage('ru');
  language.add({
    Service: 'Сервис',
    'Test@@step': 'Тест',
    'Uses {points}.': 'Стоимость: {points}.',
    '{n} points': { one: '{n} балл', few: '{n} балла', many: '{n} баллов', other: '{n} балла' },
    '{n} ms': '{n} мс',
    Empty: '',
  });
  return language;
};

describe('t', () => {
  it('translates, fills in values and keeps English when something is missing', () => {
    const { t } = russian();
    expect(t('Uses {points}.', { points: '3' })).toBe('Стоимость: 3.');
    expect(t('Not translated {n}', { n: 1234.5 })).toBe('Not translated 1\u00a0234,5');
    expect(t('Empty')).toBe('Empty');
    expect(t('Uses {points}.')).toBe('Стоимость: {points}.');
  });

  it('never shows the note for translators', () => {
    expect(russian().t('Test@@step')).toBe('Тест');
    expect(ENGLISH.t('Test@@step')).toBe('Test');
  });
});

describe('plural', () => {
  it('uses the forms of the language', () => {
    const { plural } = russian();
    const points = (n: number) => plural(n, '{n} point', '{n} points');
    expect([1, 2, 5, 11, 21].map(points)).toEqual([
      '1 балл',
      '2 балла',
      '5 баллов',
      '11 баллов',
      '21 балл',
    ]);
  });

  it('falls back to English', () => {
    expect(russian().plural(1, '{n} shard', '{n} shards')).toBe('1 shard');
    expect(ENGLISH.plural(2, '{n} shard', '{n} shards')).toBe('2 shards');
  });
});

describe('message', () => {
  const language = russian();
  language.add(
    {
      '{name} is full ({n} waiting).': '{name}: мест нет, ждут {n}.',
      '{name} ({k} instances all busy)': '{name} (заняты все: {k})',
      '{name} receives no requests.': '«{name}» не получает запросов.',
    },
    'sentences',
  );

  it('translates several finished sentences, with names and numbers inside', () => {
    expect(
      language.message(
        'Service (3 instances all busy) is full (1,250 waiting). My box receives no requests.',
      ),
    ).toBe('Сервис (заняты все: 3): мест нет, ждут 1\u00a0250. «My box» не получает запросов.');
  });

  it('shows the whole text in English if a part is unknown', () => {
    const text = 'Service receives no requests. Something new happened.';
    expect(language.message(text)).toBe(text);
  });

  it('leaves English alone', () => {
    expect(ENGLISH.message('Service receives no requests.')).toBe('Service receives no requests.');
  });
});

it('uses the separators that a language names', () => {
  const { number, decimalComma } = createLanguage('uz', { group: '\u00a0', decimal: ',' });
  expect(number(1234567.5)).toBe('1\u00a0234\u00a0567,5');
  expect(decimalComma).toBe(true);
});

it('formats measurements for the language', () => {
  expect(formatMetric({ key: 'p95_latency_ms', value: 1234.5 }, russian())).toBe('1\u00a0235 мс');
  expect(formatMetric({ key: 'success_rate', value: 99.96 }, russian())).toBe('99,96%');
});
