import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { CHALLENGE, buildPassingDesign, check, runTests } from './helpers.ts';

test('progress is shown, and moves to another browser with a file', async ({
  page,
  browser,
}, info) => {
  await page.goto('progress/');
  await expect(page.getByText('0 of 10 challenges passed, 0 of 5 lessons finished.')).toBeVisible();
  await expect(page.getByText('Your tests appear here after you run them.')).toBeVisible();

  await page.goto(CHALLENGE);
  await buildPassingDesign(page);
  await runTests(page);
  await page.goto('lessons/capacity/');
  await page.getByRole('radio', { name: '500' }).check();
  await expect(page.getByText('This lesson is marked as finished.')).toBeVisible();

  await page.goto('');
  await expect(
    page.getByRole('link', { name: /Design a URL shortener.*You passed this/ }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'My progress' }).click();
  const summary = '1 of 10 challenges passed, 1 of 5 lessons finished.';
  await expect(page.getByText(summary)).toBeVisible();
  await expect(page.getByText('Passed · 1 saved test')).toBeVisible();
  await check(page, 'progress');
  if (process.env.SHOTS) {
    await page.screenshot({
      path: `${process.env.SHOTS}/${info.project.name}-progress.png`,
      fullPage: true,
    });
  }

  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export everything' }).click();
  const file = readFileSync(await (await saving).path());

  const other = await (await browser.newContext()).newPage();
  await other.goto(new URL('progress/', info.project.use.baseURL).href);
  const input = other.getByLabel('File with exported work');
  const upload = (buffer: Buffer) =>
    input.setInputFiles({ name: 'data.json', mimeType: 'application/json', buffer });
  await upload(Buffer.from('{"nodes":[]}'));
  await expect(
    other.getByText('This file does not contain exported Proofload work.'),
  ).toBeVisible();
  await upload(file);
  await expect(other.getByText(summary)).toBeVisible();
  // The last result comes along with its chart data.
  await other.goto(new URL(CHALLENGE, info.project.use.baseURL).href);
  await other.getByRole('button', { name: 'Test', exact: true }).click();
  await expect(other.getByText('Your design meets every target')).toBeVisible();

  await other.goto(new URL('progress/', info.project.use.baseURL).href);
  await other.getByRole('button', { name: 'Delete all saved work' }).click();
  await other.getByRole('button', { name: 'Delete everything' }).click();
  await expect(other.getByText('0 of 10 challenges passed')).toBeVisible();
  await other.context().close();
});
