import { expect, test } from '@playwright/test';
import { step } from './helpers.ts';

test('a lesson leads to its experiment, and a challenge leads to its lesson', async ({ page }) => {
  await page.goto('challenges/order-emails/');
  await page.getByRole('link', { name: 'Work that can wait' }).click();
  await expect(page.getByRole('heading', { name: 'Work that can wait' })).toBeVisible();
  await page.getByRole('radio', { name: 'The line grows all day' }).check();
  await expect(page.getByText('Correct.')).toBeVisible();

  await page.getByRole('button', { name: /^Try “A queue holds the jobs”/ }).click();
  await expect(page.locator('.react-flow__node')).toHaveCount(6);
  await step(page, 'Test');
  await expect(page.getByLabel('Traffic peak (times normal)')).toHaveValue('3');
});

test('a design without replacement answers still shows its complete answers', async ({ page }) => {
  await page.goto('lessons/waiting-spreads/');
  await expect(page.getByRole('row', { name: /^Complete answers/ })).toHaveText(
    'Complete answers47%53.5%',
  );
});
