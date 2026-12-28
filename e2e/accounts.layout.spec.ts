import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { CHALLENGE, check, step } from './helpers.ts';

// `pnpm preview` has a database in memory and signs in made-up learners. See apps/api/src/dev.ts.

/** Signs in without the page, so every test has its own learner. */
async function signIn(page: Page, info: TestInfo, name: string) {
  const learner = `${name}-${info.project.name}-${info.retry}`;
  const { origin } = new URL(info.project.use.baseURL!);
  await page.goto(`${origin}/api/dev/sign-in?provider=${learner}&callbackURL=/proofload/account/`);
  await expect(page.getByText('Everything is saved in your account.')).toBeVisible();
}
const device = async (browser: Browser, info: TestInfo) =>
  (await browser.newContext({ baseURL: info.project.use.baseURL })).newPage();
const nodes = (page: Page) => page.locator('.react-flow__node');
async function addCache(page: Page) {
  await page.goto(CHALLENGE);
  await step(page, 'Build');
  await page.getByRole('button', { name: /^Cache/ }).click();
  await expect(nodes(page)).toHaveCount(5);
  // Saving waits a moment after the last change.
  await page.waitForTimeout(700);
}

test('signing in keeps the work that is already here', async ({ page }, info) => {
  const shot = async (name: string) => {
    await check(page, name);
    if (!process.env.SHOTS) return;
    const path = `${process.env.SHOTS}/${info.project.name}-${name}.png`;
    await page.screenshot({ path, fullPage: true });
  };
  await addCache(page);
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.getByText('An account is optional.')).toBeVisible();
  await shot('sign-in');
  await page.getByRole('link', { name: 'privacy' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy' })).toBeVisible();
  await shot('privacy');
  await page.goBack();
  await page.getByRole('button', { name: 'Continue with GitHub' }).click();
  await expect(page.getByText('Signed in as Ada')).toBeVisible();
  await page.goto('progress/');
  await expect(page.getByText('In progress')).toBeVisible();
});

test('two devices stay the same', async ({ page, browser }, info) => {
  await addCache(page);
  await signIn(page, info, 'devices');
  await check(page, 'account');
  if (process.env.SHOTS) {
    const path = `${process.env.SHOTS}/${info.project.name}-account.png`;
    await page.screenshot({ path, fullPage: true });
  }

  const other = await device(browser, info);
  await signIn(other, info, 'devices');
  await other.goto(CHALLENGE);
  await expect(nodes(other)).toHaveCount(5);

  // The first device has the page open while the second one changes the design.
  await page.goto(CHALLENGE);
  await step(page, 'Build');
  await expect(nodes(page)).toHaveCount(5);
  await step(other, 'Build');
  const saved = other.waitForResponse((r) => r.url().endsWith('/api/sync') && r.ok());
  await other.getByRole('button', { name: /^Queue/ }).click();
  await saved;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(nodes(page)).toHaveCount(6);
  await expect(page.getByRole('button', { name: /^Queue/ })).toBeVisible();

  // Signing out empties this browser only.
  await other.goto('account/');
  await other.getByRole('button', { name: 'Sign out' }).click();
  await expect(other.getByRole('button', { name: 'Continue with GitHub' })).toBeVisible();
  await other.goto(CHALLENGE);
  await expect(nodes(other)).toHaveCount(4);
  await page.reload();
  await expect(nodes(page)).toHaveCount(6);
  await other.context().close();
});

test('another account does not take over the work in a browser', async ({ page }, info) => {
  await addCache(page);
  await signIn(page, info, 'first');
  // The visit ends without signing out.
  await page.context().clearCookies();
  const { origin } = new URL(info.project.use.baseURL!);
  await page.goto(
    `${origin}/api/dev/sign-in?provider=second-${info.project.name}-${info.retry}&callbackURL=/proofload/account/`,
  );
  await expect(page.getByText('This browser still has work from another account.')).toBeVisible();
  await check(page, 'conflict');
  await page.getByRole('button', { name: 'Remove it from this browser' }).click();
  await expect(page.getByText('Everything is saved in your account.')).toBeVisible();
  await page.goto('progress/');
  await expect(page.getByText('In progress')).toHaveCount(0);
});

test('an account can be deleted, and the work here stays', async ({ page }, info) => {
  await addCache(page);
  await signIn(page, info, 'leaving');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByRole('button', { name: 'Continue with GitHub' })).toBeVisible();
  await page.goto(CHALLENGE);
  await expect(nodes(page)).toHaveCount(5);
});

test('work continues when the account cannot be reached', async ({ page }, info) => {
  await signIn(page, info, 'offline');
  await page.route('**/api/sync', (route) => route.abort());
  await page.goto('lessons/capacity/');
  await page.getByRole('radio', { name: '500' }).check();
  await expect(page.getByText('This lesson is marked as finished.')).toBeVisible();
  await page.goto('account/');
  await expect(page.getByText('Your account could not be reached.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('Your latest changes are not in your account yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Stay signed in' }).click();
  await page.unroute('**/api/sync');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Everything is saved in your account.')).toBeVisible();
});

test('a host without accounts does not mention them', async ({ page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('progress/');
  await expect(page.getByText('Your work is saved only in this browser.')).toBeVisible();
  await expect(page.getByRole('link', { name: /sign in/i })).toHaveCount(0);
});
