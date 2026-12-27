import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const CHALLENGE = 'challenges/url-shortener/';

export const step = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name }).click();

export async function runTests(page: Page) {
  await step(page, 'Test');
  await page.getByRole('button', { name: /^Run the tests/ }).click();
  await expect(page.locator('.verdict-box')).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole('button', { name: 'Run the tests again' })).toBeVisible();
}

export const selectComponent = (page: Page, name: string) =>
  page.locator('.react-flow__node').filter({ hasText: name }).click();

export async function setNumber(page: Page, label: string, value: number) {
  const input = page.getByRole('spinbutton', { name: label });
  await input.fill(String(value));
  await input.press('Enter');
}

/** Turns the starting design into one that passes: a cache, two replicas and eight services. */
export async function buildPassingDesign(page: Page) {
  await step(page, 'Build');
  await page.getByRole('button', { name: /^Cache/ }).click();
  await setNumber(page, 'Instances', 2);
  await selectComponent(page, 'Link service');
  await setNumber(page, 'Instances', 8);
  await page.getByLabel('Connect to').selectOption({ label: 'Cache' });
  await selectComponent(page, 'Link database');
  await setNumber(page, 'Read replicas', 2);
}

export async function answerQuestions(page: Page) {
  await step(page, 'Explain');
  await page.getByLabel(/Where is the bottleneck/).fill('The database. It was 100% busy.');
  await page
    .getByLabel(/What happens to your design when the cache/)
    .fill('Replicas take the reads.');
  await page.getByLabel(/What did you give up/).fill('Deleted links may work for a while.');
}

/** Checks accessibility and that nothing makes the page scroll sideways. */
export async function check(page: Page, where: string) {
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
