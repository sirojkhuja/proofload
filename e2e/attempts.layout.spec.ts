import { expect, test } from '@playwright/test';
import { CHALLENGE, buildPassingDesign, runTests, step } from './helpers.ts';

test('compares chosen attempts and identifies older test versions', async ({ page }, info) => {
  await page.goto(CHALLENGE);
  await runTests(page);
  await buildPassingDesign(page);
  await runTests(page);

  await page.getByText('Compare attempts', { exact: true }).click();
  const first = page.getByLabel('First attempt');
  const second = page.getByLabel('Second attempt');
  const table = page.getByRole('table', { name: 'Saved attempt results' });
  await expect(first.getByRole('option')).toHaveCount(2);
  // The list and the comparison use the same names.
  const [name] = await first.getByRole('option').allTextContents();
  await expect(page.locator('.attempts li').first()).toContainText(name);
  const firstId = await first.inputValue();
  const secondId = await second.inputValue();
  await expect(table.getByRole('row', { name: 'Verdict Passed Targets missed' })).toBeVisible();
  await expect(table.getByRole('row', { name: /Complexity points 23 \d+/ })).toBeVisible();
  if (process.env.SHOTS) {
    await table
      .locator('..')
      .screenshot({ path: `${process.env.SHOTS}/${info.project.name}-attempts.png` });
  }

  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('proofload');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction('attempts', 'readwrite');
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      const attempts = transaction.objectStore('attempts');
      const request = attempts.getAll();
      request.onsuccess = () => {
        const saved = request.result[0];
        attempts.put({
          ...saved,
          id: 'older-test',
          createdAt: '2020-01-01T12:00:00.000Z',
          challengeVersion: '0.1.0',
          complexityPoints: undefined,
          runs: saved.runs.map((run: { engineVersion: string }) => ({
            ...run,
            engineVersion: 'previous-engine',
          })),
        });
      };
    });
    db.close();
  });

  await page.reload();
  await step(page, 'Test');
  await page.getByText('Compare attempts', { exact: true }).click();
  await expect(first.getByRole('option')).toHaveCount(3);
  await first.selectOption('older-test');
  await second.selectOption(firstId);
  await expect(
    page.getByText('These attempts used different challenge and engine versions.'),
  ).toBeVisible();
  await expect(table.getByRole('row', { name: 'Complexity points Not recorded 23' })).toBeVisible();
  await second.selectOption(secondId);
  await expect(table.getByRole('row', { name: 'Challenge version 0.1.0 1.0.0' })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});
