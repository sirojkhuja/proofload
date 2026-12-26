import { expect, test } from '@playwright/test';
import { runTests, selectComponent, setNumber, step } from './helpers.ts';

test('a separate limit protects the apps, a shared one does not', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: /Protect an API from one noisy client/ }).click();
  await step(page, 'Build');
  await page.getByRole('button', { name: /^Rate limiter/ }).click();
  await setNumber(page, 'Requests per second', 2500);
  await page.getByLabel('Connect to').selectOption({ label: 'Load balancer' });
  for (const user of ['Shop apps', 'Partner script']) {
    await selectComponent(page, user);
    await page.getByRole('button', { name: /Load balancer reads and writes/ }).click();
    await page.getByRole('button', { name: 'Remove connection' }).click();
    await selectComponent(page, user);
    await page.getByLabel('Connect to').selectOption({ label: 'Rate limiter' });
  }
  await expect(page.getByText('No problems found.')).toBeVisible();
  await runTests(page);
  await expect(page.getByText('Your design does not meet every target yet')).toBeVisible();

  await step(page, 'Build');
  await selectComponent(page, 'Rate limiter');
  await page
    .getByLabel('Who shares the limit')
    .selectOption({ label: 'A separate limit for each client' });
  await runTests(page);
  await expect(page.getByText('Your design meets every target')).toBeVisible();
});
