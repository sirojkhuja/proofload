import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { runTests, selectComponent, step } from './helpers.ts';

const folder = join(import.meta.dirname, '../content/challenges');
const ids = readdirSync(folder);

test('the home page lists every challenge', async ({ page }) => {
  await page.goto('');
  await expect(page.locator('.challenge-list li')).toHaveCount(ids.length);
});

for (const id of ids) {
  test(`${id} opens, and a wrong design fails in the browser too`, async ({ page }) => {
    const { title, start } = JSON.parse(readFileSync(join(folder, id, 'challenge.json'), 'utf8'));
    await page.goto(`challenges/${id}/`);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.locator('.react-flow__node')).toHaveCount(start.nodes.length);
    await runTests(page);
    await expect(page.getByText('Your design does not meet every target yet')).toBeVisible();
  });
}

test('a time limit and a fallback keep the shop open', async ({ page }) => {
  await page.goto('challenges/slow-partner/');
  await step(page, 'Build');
  await selectComponent(page, 'Shop service');
  await page.getByRole('spinbutton', { name: 'Instances' }).fill('8');
  await page.getByRole('spinbutton', { name: 'Instances' }).press('Enter');
  await page.getByRole('button', { name: /^Suggestions reads only/ }).click();
  await page.getByLabel('Stop waiting after (ms)').fill('200');
  await page.getByLabel('Stop waiting after (ms)').press('Enter');
  await page
    .getByLabel('If the call fails for good')
    .selectOption({ label: 'Continue without this part' });
  await runTests(page);
  await expect(page.getByText('Your design meets every target')).toBeVisible();
});
