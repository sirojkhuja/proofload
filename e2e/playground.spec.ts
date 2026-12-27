import { expect, test, type Page } from '@playwright/test';
import { setNumber, step } from './helpers.ts';

const nodes = (page: Page) => page.locator('.react-flow__node');

async function run(page: Page) {
  await step(page, 'Test');
  await page.getByRole('button', { name: /^Run the tests/ }).click();
  await expect(page.getByRole('button', { name: 'Run the tests again' })).toBeVisible({
    timeout: 45_000,
  });
}

test('a learner builds, breaks and shares their own idea', async ({ page, browser }) => {
  await page.goto('');
  await page.getByRole('link', { name: 'Open the playground' }).click();
  await expect(page.getByLabel('Name')).toHaveValue('My first idea');
  await expect(nodes(page)).toHaveCount(4);
  await page.getByLabel('Name').fill('Photo app');

  await step(page, 'Build');
  await page.getByRole('button', { name: /^Cache/ }).click();
  await setNumber(page, 'Answers reads (%)', 80);
  await expect(page.getByRole('spinbutton', { name: 'Room for items' })).toHaveCount(0);
  await page
    .getByLabel('How hits are decided')
    .selectOption({ label: 'A real memory with limited room' });
  await expect(page.getByRole('spinbutton', { name: 'Room for items' })).toBeVisible();
  await page.getByTestId('rf__node-api').click();
  await page.getByLabel('Connect to').selectOption({ label: 'Cache' });
  await page.getByRole('button', { name: /^Cache reads and writes/ }).click();
  await page.getByLabel('Stop waiting after (ms)').fill('50');
  await page.getByLabel('Stop waiting after (ms)').press('Enter');
  await expect(page.getByText('No problems found.')).toBeVisible();

  await step(page, 'Test');
  await page.getByLabel('Component that fails').selectOption({ label: 'Database' });
  await run(page);
  await expect(page.getByRole('heading', { name: 'Normal traffic' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Failure: Database' })).toBeVisible();
  await page.getByLabel('Requests per second').fill('2000');
  await page.getByLabel('Requests per second').press('Enter');
  await expect(page.getByText(/These results are for an earlier version/)).toBeVisible();

  // Someone else opens the link in a browser that has no saved work.
  await step(page, 'Designs');
  await page.getByRole('button', { name: 'Copy a link to share' }).click();
  const link = await page.getByLabel('Link to this design').inputValue();
  const other = await browser.newContext();
  const visitor = await other.newPage();
  await visitor.goto(link);
  await expect(nodes(visitor)).toHaveCount(5);
  await expect(visitor.getByText('Photo app')).toBeVisible();
  expect(visitor.url()).not.toContain('#');
  await step(visitor, 'Test');
  await expect(visitor.getByLabel('Requests per second')).toHaveValue('2000');
  await other.close();
});

test('designs are kept side by side', async ({ page }) => {
  await page.goto('playground/');
  await page.getByLabel('Name').fill('First');
  await page.getByRole('button', { name: /^A chat application/ }).click();
  await expect(nodes(page)).toHaveCount(6);
  await step(page, 'Designs');
  await page.getByRole('button', { name: /^First/ }).click();
  await expect(nodes(page)).toHaveCount(4);
  await page.reload();
  await expect(nodes(page)).toHaveCount(4);
  await step(page, 'Designs');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete this design' }).click();
  await expect(nodes(page)).toHaveCount(6);
  await step(page, 'Designs');
  await expect(page.getByRole('button', { name: /^First/ })).toHaveCount(0);
});

test('attempts are kept, compared, restored and deleted with the design', async ({ page }) => {
  await page.goto('playground/');
  await page.getByRole('button', { name: /^A chat application/ }).click();
  await run(page);
  await expect(page.getByText('Your attempts')).toHaveCount(0);
  const rate = page.getByLabel('Requests per second');
  const before = await rate.inputValue();
  await rate.fill('7');
  await rate.press('Enter');
  await run(page);
  const list = page.locator('.attempts li');
  await expect(list).toHaveCount(2);
  await page.reload();
  await step(page, 'Test');
  await expect(list.first()).toContainText('Attempt 2 · ');
  await expect(list.last()).toContainText('Attempt 1 · ');

  await page.getByText('Compare attempts', { exact: true }).click();
  const names = await page.getByLabel('First attempt').getByRole('option').allTextContents();
  expect(await list.first().textContent()).toContain(names[0]);
  const table = page.getByRole('table', { name: 'Saved attempt results' });
  await expect(table.getByRole('columnheader')).toHaveText(['Result', 'Attempt 2', 'Attempt 1']);
  await expect(table.getByRole('row', { name: /^Requests per second 7 / })).toBeVisible();
  await expect(
    table.getByRole('row', { name: /^Successful requests Normal traffic/ }),
  ).toBeVisible();
  await expect(table.getByRole('row', { name: /Verdict|Complexity/ })).toHaveCount(0);

  await list.last().getByRole('button', { name: 'Restore' }).click();
  await expect(rate).toHaveValue(before);

  await step(page, 'Designs');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete this design' }).click();
  await expect(page.locator('.design-title')).toHaveText('My first idea');
  const left = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('proofload');
        open.onsuccess = () => {
          const count = open.result.transaction('attempts').objectStore('attempts').count();
          count.onsuccess = () => resolve(count.result);
        };
      }),
  );
  expect(left).toBe(0);
});

test('a challenge design can continue in the playground', async ({ page }) => {
  await page.goto('challenges/rate-limiter/');
  await page.getByText('Your data').click();
  await page.getByRole('button', { name: 'Open a copy in the playground' }).click();
  await expect(page.getByRole('heading', { name: 'Playground' })).toBeVisible();
  await expect(nodes(page)).toHaveCount(5);
  await run(page);
  await expect(page.getByText('No problems found.')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Normal traffic' })).toBeVisible();
});

test('a broken link is explained and does not lose work', async ({ page }) => {
  await page.goto('playground/#design=not-a-design');
  await expect(page.getByText(/link did not contain a design/)).toBeVisible();
  await expect(nodes(page)).toHaveCount(4);
});
