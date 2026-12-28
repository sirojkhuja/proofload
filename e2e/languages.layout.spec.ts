import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { CHALLENGE, check } from './helpers.ts';

type Texts = Record<string, string | Record<string, string>>;
const root = join(import.meta.dirname, '../content/translations');
const read = (code: string, file: string) =>
  // The site shows the Uzbek ʻ with another character, because of its font.
  JSON.parse(readFileSync(join(root, code, file), 'utf8').replaceAll('ʻ', '‘'));
const languages = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => {
    const files = readdirSync(join(root, d.name), { recursive: true, encoding: 'utf8' }).filter(
      (f) => f.endsWith('.json') && f !== 'language.json',
    );
    const texts: Texts = Object.assign({}, ...files.map((f) => read(d.name, f)));
    return { code: d.name, info: read(d.name, 'language.json') as { locale: string }, texts };
  });

/** Finds text on the page that has a translation but is shown in English. */
async function findEnglish(page: Page, texts: Texts) {
  const shown = await page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.replace(/\s+/g, ' ').trim();
      if (text) found.push(text);
    }
    for (const e of document.querySelectorAll('[aria-label]')) found.push(e.ariaLabel ?? '');
    return found;
  });
  return shown.filter((s) => {
    const translation = texts[s];
    return typeof translation === 'string' && translation !== '' && translation !== s;
  });
}

for (const { code, info, texts } of languages) {
  const t = (text: string) => (texts[text] as string) || text;

  test(`${code}: every screen is translated, accessible and fits`, async ({ page }, project) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const look = async (where: string) => {
      await check(page, `${code} ${where}`);
      expect(await findEnglish(page, texts), `English on ${where}`).toEqual([]);
      if (process.env.SHOTS) {
        const name = `${project.project.name}-${code}-${where.replaceAll(' ', '-')}.png`;
        await page.screenshot({ path: `${process.env.SHOTS}/${name}`, fullPage: true });
      }
    };
    const step = (n: number) => page.locator('.steps button').nth(n).click();
    const run = async () => {
      await page.getByRole('button', { name: t('Run the tests'), exact: true }).click();
      await expect(page.getByRole('button', { name: t('Run the tests again') })).toBeVisible({
        timeout: 45_000,
      });
    };

    await page.goto(`${code}/`);
    await expect(page.locator('html')).toHaveAttribute('lang', info.locale);
    await expect(page.locator('h1')).toHaveText(t('Learn system design by testing it'));
    await look('home');

    await page.goto(`${code}/${CHALLENGE}`);
    await expect(page.locator('.react-flow__node')).toHaveCount(4);
    await look('brief');
    await step(1);
    await page.getByTestId('rf__node-db').click();
    await look('component');
    await page.locator('.links button').first().or(page.locator('.palette button').first()).click();
    await look('build');
    await step(2);
    await run();
    await look('test');
    await step(3);
    for (const box of await page.locator('textarea').all()) await box.fill('100%');
    await look('explain');
    await step(4);
    await page.getByRole('button', { name: t('See an example review') }).click();
    for (const item of await page.locator('details:not([open]) > summary').all()) {
      if (await item.isVisible()) await item.click();
    }
    await look('review');

    await page.goto(`${code}/lessons/waiting-spreads/`);
    await page.getByRole('radio').first().check();
    await look('lesson');

    await page.goto(`${code}/playground/`);
    await expect(page.locator('.react-flow__node')).toHaveCount(4);
    await look('playground designs');
    await page.getByRole('button', { name: t('A partner service that breaks') }).click();
    await expect(page.locator('.react-flow__node')).toHaveCount(6);
    await page
      .locator('.react-flow__node')
      .filter({ hasText: t('Shop service') })
      .click();
    await page.locator('.settings .links button').first().click();
    await look('playground connection');
    await step(2);
    await run();
    await page.getByLabel(t('Requests per second')).fill('40');
    await page.getByLabel(t('Requests per second')).press('Enter');
    await page.getByRole('button', { name: t('Run the tests again') }).click();
    await page.getByText(t('Compare attempts'), { exact: true }).click({ timeout: 45_000 });
    await look('playground test');
    await step(3);
    for (const box of await page.locator('textarea').all()) await box.fill('100%');
    await look('playground explain');
    await step(4);
    for (const item of await page.locator('details:not([open]) > summary').all()) {
      if (await item.isVisible()) await item.click();
    }
    await look('playground review');

    await page.goto(`${code}/progress/`);
    await expect(page.locator('h1')).toHaveText(t('My progress'));
    await look('progress');
    await page.goto(`${code}/account/`);
    await expect(page.getByRole('button', { name: /GitHub/ })).toBeVisible();
    await look('account');
    await page.goto(`${code}/privacy/`);
    await expect(page.locator('h1')).toHaveText(t('Privacy'));
    await look('privacy');
    expect(errors).toEqual([]);
  });
}

test('changing the language keeps the page and the work', async ({ page }) => {
  await page.goto(CHALLENGE);
  await page.locator('.steps button').nth(1).click();
  await page.getByRole('button', { name: /^Cache/ }).click();
  await expect(page.locator('.react-flow__node')).toHaveCount(5);
  // Saving waits a moment after the last change.
  await page.waitForTimeout(700);

  const choose = async (code: string) => {
    await page.locator('.languages summary').click();
    await page.locator(`.languages a[lang="${code}"]`).click();
  };
  for (const { code, info, texts } of languages) {
    await choose(info.locale);
    await expect(page).toHaveURL(new RegExp(`/${code}/${CHALLENGE}$`));
    const nodes = page.locator('.react-flow__node');
    await expect(nodes).toHaveCount(5);
    await expect(nodes.filter({ hasText: texts.Cache as string })).toHaveCount(1);
  }
  await choose('en');
  await expect(page.locator('.react-flow__node').filter({ hasText: 'Cache' })).toHaveCount(1);
});
