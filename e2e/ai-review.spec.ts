import { expect, test, type Page } from '@playwright/test';
import { CHALLENGE, answerQuestions, runTests, step } from './helpers.ts';

const API = 'https://api.anthropic.com/**';
const KEY = 'sk-ant-test-only';
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const review = {
  summary: 'You found the bottleneck.',
  strengths: [],
  findings: [
    {
      title: 'The database is overloaded',
      category: 'capacity',
      severity: 'critical',
      explanation: 'It cannot serve every redirect.',
      evidenceRefs: ['req:success-everyday:normal'],
      affectedComponentIds: ['db'],
      suggestedImprovement: 'Send it fewer reads.',
      tradeoff: null,
      confidence: 'high',
    },
    {
      title: 'An invented problem',
      category: 'latency',
      severity: 'high',
      explanation: 'Redirects take 4,321 ms.',
      evidenceRefs: ['req:success-everyday:normal'],
      affectedComponentIds: [],
      suggestedImprovement: null,
      tradeoff: null,
      confidence: 'high',
    },
  ],
  rubricAssessments: [],
  nextExperiment: null,
  nextQuestion: null,
};

/** Never calls the real API. Every request to it is answered here. */
async function mockApi(page: Page, status: number, body: unknown) {
  const requests: { url: string; body: string }[] = [];
  await page.route(API, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    requests.push({ url: request.url(), body: request.postData() ?? '' });
    return route.fulfill({ status, headers: cors, json: body });
  });
  return requests;
}
async function askForReview(page: Page) {
  await page.goto(CHALLENGE);
  await runTests(page);
  await answerQuestions(page);
  await step(page, 'Review');
  await page.getByLabel('Anthropic API key').fill(KEY);
  await page.getByRole('button', { name: 'Get a review' }).click();
}

test('shows supported findings, drops invented ones and never stores the key', async ({ page }) => {
  const requests = await mockApi(page, 200, {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-6',
    content: [{ type: 'text', text: JSON.stringify(review) }],
    stop_reason: 'end_turn',
    usage: { input_tokens: 1, output_tokens: 1 },
  });
  await askForReview(page);
  await expect(page.getByRole('heading', { name: /The database is overloaded/ })).toBeVisible();
  await expect(page.getByText('An invented problem')).toHaveCount(0);
  await expect(page.getByText(/1 statement was left out/)).toBeVisible();
  // The AI has no say in the result.
  await expect(page.getByText('Your design does not meet every target yet')).toBeVisible();

  expect(requests).toHaveLength(1);
  expect(requests[0].url + requests[0].body).not.toContain(KEY);

  await page.getByRole('button', { name: /Show on the diagram: Link database/ }).click();
  await expect(page.locator('.node.highlighted')).toContainText('Link database');

  await page.waitForTimeout(800);
  const stored = await page.evaluate(async () => {
    const dump: unknown[] = [{ ...localStorage }, { ...sessionStorage }, location.href];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const open = indexedDB.open(name!);
        open.onsuccess = () => resolve(open.result);
      });
      for (const store of db.objectStoreNames) {
        dump.push(
          await new Promise((resolve) => {
            const all = db.transaction(store).objectStore(store).getAll();
            all.onsuccess = () => resolve(all.result);
          }),
        );
      }
      db.close();
    }
    return JSON.stringify(dump);
  });
  expect(stored).toContain('The database is overloaded');
  expect(stored).not.toContain(KEY);

  await page.reload();
  await step(page, 'Review');
  await expect(page.getByRole('heading', { name: /The database is overloaded/ })).toBeVisible();
  await expect(page.getByLabel('Anthropic API key')).toHaveValue('');
});

test('a rejected key leaves the results usable', async ({ page }) => {
  await mockApi(page, 401, {
    type: 'error',
    error: { type: 'authentication_error', message: 'no' },
  });
  await askForReview(page);
  await expect(page.getByText('The provider did not accept this API key.')).toBeVisible();
  await expect(page.locator('.verdict-box')).toBeVisible();
  await expect(page.getByLabel('Anthropic API key')).toBeVisible();
  await expect(page.getByText('Check your reasoning')).toBeVisible();
});
