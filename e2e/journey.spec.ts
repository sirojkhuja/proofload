import { expect, test } from '@playwright/test';
import { CHALLENGE, answerQuestions, buildPassingDesign, runTests, step } from './helpers.ts';

test('a learner completes the challenge from brief to review', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: 'Start with a URL shortener' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Design a URL shortener' }),
  ).toBeVisible();

  await page.getByRole('radio', { name: 'The database runs out of capacity first' }).check();
  await page.getByRole('button', { name: 'Test the starting design' }).click();
  await page.getByRole('button', { name: 'Run the tests' }).click();
  await expect(page.getByText('Your design does not meet every target yet')).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByText('Not needed: your design has no cache.').first()).toBeVisible();

  await buildPassingDesign(page);
  await expect(page.getByText('Design changed since the last test.')).toBeVisible();
  await runTests(page);
  await expect(page.getByText('Your design meets every target')).toBeVisible();

  await step(page, 'Review');
  await expect(
    page.getByText('They open after you test a design and answer the questions.'),
  ).toBeVisible();
  await answerQuestions(page);
  await page.getByRole('button', { name: 'Go to the review' }).click();
  await page.getByText('Read replicas without a cache').click();
  await page.getByRole('button', { name: 'Compare with yours' }).filter({ visible: true }).click();
  await expect(page.getByRole('row', { name: /Complexity points 23 25/ })).toBeVisible({
    timeout: 45_000,
  });

  await page.getByRole('button', { name: 'See an example review' }).click();
  await expect(page.getByText('no AI was used')).toBeVisible();
});

test('work survives a reload and can be deleted', async ({ page }) => {
  await page.goto(CHALLENGE);
  await buildPassingDesign(page);
  await step(page, 'Explain');
  await page.getByLabel(/Where is the bottleneck/).fill('Saved answer');
  await page.waitForTimeout(800);
  await page.reload();
  await expect(
    page.locator('.react-flow__node').filter({ hasText: 'primary + 2 replicas' }),
  ).toBeVisible();
  await step(page, 'Explain');
  await expect(page.getByLabel(/Where is the bottleneck/)).toHaveValue('Saved answer');

  await page.getByText('Your data', { exact: true }).click();
  await page.getByRole('button', { name: 'Delete all saved work' }).click();
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.locator('.react-flow__node').filter({ hasText: 'primary only' })).toBeVisible();
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.locator('.react-flow__node').filter({ hasText: 'primary only' })).toBeVisible();
});

test('editing: undo, redo, connection settings and removal', async ({ page }) => {
  await page.goto(CHALLENGE);
  await step(page, 'Build');
  const nodes = page.locator('.react-flow__node');
  await expect(nodes).toHaveCount(4);
  await page.getByRole('button', { name: /^Queue/ }).click();
  await expect(nodes).toHaveCount(5);
  await expect(page.getByText('Queue receives no requests.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(nodes).toHaveCount(4);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(nodes).toHaveCount(5);
  await nodes.filter({ hasText: 'Link service' }).click();
  await page.getByRole('button', { name: /Link database reads and writes/ }).click();
  await page.getByRole('radio', { name: 'Reads only' }).check();
  await expect(
    page.getByText('No write path connects the users to a place that stores data.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Remove connection' }).click();
  await expect(
    page.getByText('No read path connects the users to a place that stores data.'),
  ).toBeVisible();
});

test('a run can be cancelled and the design is kept', async ({ page }) => {
  await page.goto(CHALLENGE);
  await step(page, 'Test');
  await page.getByRole('button', { name: 'Run the tests' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Run the tests' })).toBeVisible();
  await expect(page.locator('.verdict-box')).toHaveCount(0);
  await expect(page.locator('.react-flow__node')).toHaveCount(4);
});

test('damaged and unsafe files are refused', async ({ page }) => {
  await page.goto(CHALLENGE);
  await page.getByText('Your data', { exact: true }).click();
  const input = page.locator('input[type=file]');
  const upload = (text: string) =>
    input.setInputFiles({
      name: 'd.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  await upload('{ not json');
  await expect(page.getByText('This file is not valid JSON.')).toBeVisible();
  await upload('{"nodes":[{"id":"<img src=x onerror=alert(1)>"}]}');
  await expect(page.getByText('This file is not a Proofload design.')).toBeVisible();
  await upload(`"${'x'.repeat(300_000)}"`);
  await expect(page.getByText('This file is too large to be a design.')).toBeVisible();
  await expect(page.locator('.react-flow__node')).toHaveCount(4);
});
