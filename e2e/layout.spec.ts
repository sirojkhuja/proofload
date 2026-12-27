import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { CHALLENGE, answerQuestions, runTests, step } from './helpers.ts';

async function check(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const summary = violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary, `accessibility on ${where}`).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `sideways scroll on ${where}`).toBeLessThanOrEqual(0);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`every screen is accessible and fits, ${colorScheme}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const shot = (name: string) =>
      process.env.SHOTS
        ? page.screenshot({
            path: `${process.env.SHOTS}/${info.project.name}-${colorScheme}-${name}.png`,
          })
        : undefined;

    await page.goto('');
    await check(page, 'home');
    await shot('home');
    await page.goto(CHALLENGE);
    await expect(page.locator('.react-flow__node')).toHaveCount(4);
    await check(page, 'brief');
    await shot('brief');
    await step(page, 'Build');
    await page.locator('.react-flow__node').filter({ hasText: 'Link service' }).click();
    await check(page, 'build');
    await shot('build');
    await runTests(page);
    await check(page, 'test');
    await shot('test');
    await answerQuestions(page);
    await check(page, 'explain');
    await step(page, 'Review');
    await page.getByRole('button', { name: 'See an example review' }).click();
    await check(page, 'review');
    await shot('review');

    await page.goto('lessons/waiting-spreads/');
    await page.getByRole('radio').first().check();
    await expect(page.getByText('Not quite.')).toBeVisible();
    await check(page, 'lesson');
    await shot('lesson');

    await page.goto('playground/');
    await expect(page.locator('.react-flow__node')).toHaveCount(4);
    await check(page, 'playground designs');
    await shot('playground-designs');
    await page.getByRole('button', { name: /^A partner service that breaks/ }).click();
    await expect(page.locator('.react-flow__node')).toHaveCount(6);
    await check(page, 'playground build');
    await shot('playground-build');
    await page.locator('.react-flow__node').filter({ hasText: 'Shop service' }).click();
    await page.getByRole('button', { name: /^Circuit breaker reads only/ }).click();
    await check(page, 'playground connection');
    await shot('playground-connection');
    await step(page, 'Test');
    await page.getByRole('button', { name: 'Run the tests' }).click();
    await expect(page.getByRole('button', { name: 'Run the tests again' })).toBeVisible({
      timeout: 45_000,
    });
    await check(page, 'playground test');
    await shot('playground-test');
    expect(errors).toEqual([]);
  });
}

test('measurement definitions are available by keyboard and touch', async ({ page }, info) => {
  await page.goto(CHALLENGE);
  await runTests(page);
  const measurements = page.locator('summary').filter({ hasText: 'All measurements' }).first();
  if (info.project.name === 'mobile') {
    await measurements.tap();
  } else {
    await measurements.focus();
    await measurements.press('Enter');
  }
  const table = page.getByRole('table', { name: /^Measurements for / }).first();
  await expect(
    table
      .getByRole('rowheader', { name: /Successful requests/ })
      .getByText('Share of user requests in the measured period that succeeded.'),
  ).toBeVisible();
  await expect(
    table
      .getByRole('rowheader', { name: /, busy/ })
      .getByText('Average share of processing slots in use in the measured period.')
      .first(),
  ).toBeVisible();

  await check(page, 'measurements');
  if (process.env.SHOTS) {
    await table.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-measurements.png` });
  }
});

test('unknown pages explain themselves', async ({ page }) => {
  await page.goto('challenges/nope/');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
