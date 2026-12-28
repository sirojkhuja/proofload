import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDevApi } from './dev.ts';
import { LIMITS, type SyncItem, type SyncResponse } from './sync.ts';

const ORIGIN = 'http://localhost:5173';
let api: Awaited<ReturnType<typeof createDevApi>>;
beforeAll(async () => {
  api = await createDevApi(ORIGIN);
});
afterEach(() => vi.restoreAllMocks());

const send = (path: string, init: RequestInit = {}) =>
  api.handle(
    new Request(ORIGIN + path, {
      ...init,
      headers: { origin: ORIGIN, 'content-type': 'application/json', ...init.headers },
    }),
  );
/** Each name is another learner. */
async function signIn(name: string) {
  const response = await send(`/api/dev/sign-in?provider=${name}`);
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const me = await (await send('/api/me', { headers: { cookie } })).json();
  const user = me.user.id as string;
  const post = (path: string, body: unknown, headers = {}) =>
    send(path, { method: 'POST', body: JSON.stringify(body), headers: { cookie, ...headers } });
  const sync = async (since: number, changes: SyncItem[] = []) =>
    (await (await post('/api/sync', { user, since, changes })).json()) as SyncResponse;
  return { cookie, user, post, sync };
}
const item = (id: string, minute: number, data: string | null = '{}'): SyncItem => ({
  id,
  changedAt: new Date(Date.UTC(2026, 10, 28, 0, minute)).toISOString(),
  data,
});

describe('accounts', () => {
  it('tells a visitor how to sign in, without using the database', async () => {
    const query = vi.spyOn(api.db, 'selectFrom');
    expect(await (await send('/api/me')).json()).toEqual({
      providers: ['github', 'google'],
      user: null,
    });
    expect(query).not.toHaveBeenCalled();
  });

  it('keeps no address, browser, picture or provider token', async () => {
    const { cookie } = await signIn('private');
    const me = await (await send('/api/me', { headers: { cookie } })).json();
    expect(me.user).toEqual({ id: expect.any(String), name: 'Ada', email: 'private@example.com' });
    const { internalAdapter } = await api.auth.$context;
    await internalAdapter.createAccount({
      userId: me.user.id,
      providerId: 'github',
      accountId: '42',
      accessToken: 'token',
      idToken: 'token',
    });
    const rows = async (table: string) =>
      JSON.stringify(
        await api.db
          .selectFrom(table as 'user')
          .selectAll()
          .execute(),
      );
    expect(await rows('account')).not.toContain('"token"');
    const [session] = JSON.parse(await rows('session'));
    expect(session).toMatchObject({ ipAddress: null, userAgent: null });
    expect(JSON.parse(await rows('user'))[0].image).toBeNull();
  });

  it('starts a real sign-in at the provider', async () => {
    const response = await api.auth.handler(
      new Request(`${ORIGIN}/api/auth/sign-in/social`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'github', callbackURL: `${ORIGIN}/account/` }),
      }),
    );
    const { url } = await response.json();
    expect(url).toContain('https://github.com/login/oauth/authorize');
    expect(new URL(url).searchParams.get('redirect_uri')).toBe(
      `${ORIGIN}/api/auth/callback/github`,
    );
    const elsewhere = await api.auth.handler(
      new Request(`${ORIGIN}/api/auth/sign-in/social`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'github', callbackURL: 'https://evil.example/' }),
      }),
    );
    expect(elsewhere.status).toBe(403);
  });

  it('deletes an account with all its work, and nobody else’s', async () => {
    const leaving = await signIn('leaving');
    const staying = await signIn('staying');
    await leaving.sync(0, [item('done:lesson:capacity', 1)]);
    await staying.sync(0, [item('done:lesson:capacity', 1)]);
    const left = await api.db.selectFrom('item').selectAll().execute();
    expect((await leaving.post('/api/auth/delete-user', {})).status).toBe(200);
    expect(await api.db.selectFrom('item').selectAll().execute()).toHaveLength(left.length - 1);
    expect(
      (await leaving.post('/api/sync', { user: leaving.user, since: 0, changes: [] })).status,
    ).toBe(401);
    expect((await staying.sync(0)).changes).toHaveLength(1);
  });
});

describe('sync', () => {
  it('brings changes to another browser once', async () => {
    const { sync } = await signIn('one');
    const sent = await sync(0, [item('draft:news-feed', 1, '{"a":1}'), item('attempt:x', 1)]);
    expect(sent).toEqual({ revision: 1, changes: [], more: false });
    const other = await sync(0);
    expect(other.changes.map((c) => c.id)).toEqual(['attempt:x', 'draft:news-feed']);
    expect(await sync(other.revision)).toEqual({ revision: 1, changes: [], more: false });
  });

  it('keeps the latest change, also when it arrives first', async () => {
    const { sync } = await signIn('two');
    await sync(0, [item('draft:a', 5, '"new"')]);
    const late = await sync(0, [item('draft:a', 3, '"old"')]);
    expect(late.changes).toEqual([item('draft:a', 5, '"new"')]);
    await sync(1, [item('draft:a', 7, null)]);
    expect((await sync(1)).changes).toEqual([item('draft:a', 7, null)]);
  });

  it('does not let a wrong clock win for ever', async () => {
    const { sync } = await signIn('clock');
    await sync(0, [{ ...item('draft:a', 0), changedAt: '2999-01-01T00:00:00.000Z' }]);
    const [saved] = (await sync(0)).changes;
    expect(new Date(saved.changedAt).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('keeps learners apart', async () => {
    const [a, b] = await Promise.all([signIn('a'), signIn('b')]);
    await a.sync(0, [item('draft:a', 1, '"secret"')]);
    expect((await b.sync(0)).changes).toEqual([]);
    await b.sync(0, [item('draft:a', 9, '"mine"')]);
    expect((await a.sync(0)).changes).toEqual([item('draft:a', 1, '"secret"')]);
  });

  it('loses nothing when browsers save at the same time', async () => {
    const { sync } = await signIn('busy');
    await Promise.all(Array.from({ length: 8 }, (_, i) => sync(0, [item(`draft:d${i}`, i)])));
    const all = await sync(0);
    expect(all.changes).toHaveLength(8);
    expect(all.revision).toBe(8);
  });

  it('sends a lot of work in parts', async () => {
    const { sync } = await signIn('large');
    const big = JSON.stringify('x'.repeat(600_000));
    for (let i = 0; i < 4; i++) await sync(9, [item(`attempt:${i}`, i, big)]);
    const ids: string[] = [];
    let since = 0;
    for (let more = true, n = 0; more && n < 10; n++) {
      const part = await sync(since);
      ids.push(...part.changes.map((c) => c.id));
      ({ more, revision: since } = part);
    }
    expect(ids).toEqual(['attempt:0', 'attempt:1', 'attempt:2', 'attempt:3']);
  });

  it('refuses strangers, other sites, bad data and too much data', async () => {
    const { post, user } = await signIn('limits');
    const empty = { user, since: 0, changes: [] };
    const status = async (response: Promise<Response>) => (await response).status;
    const anonymous = send('/api/sync', { method: 'POST', body: JSON.stringify(empty) });
    expect(await status(anonymous)).toBe(401);
    expect(await status(post('/api/sync', empty, { origin: 'https://evil.example' }))).toBe(403);
    expect(await status(post('/api/sync', { ...empty, user: 'someone-else' }))).toBe(401);
    expect(await status(post('/api/sync', { ...empty, since: -1 }))).toBe(400);
    expect(await status(post('/api/sync', { ...empty, changes: [item('user:x', 1)] }))).toBe(400);
    expect(await status(post('/api/sync', { x: 'x'.repeat(LIMITS.requestBytes) }))).toBe(413);
    const part = JSON.stringify('x'.repeat(900_000));
    const fill = (n: number) =>
      post('/api/sync', {
        ...empty,
        changes: [0, 1, 2, 3].map((i) => item(`attempt:${n}-${i}`, n, part)),
      });
    let last = 200;
    for (let n = 0; n < 9 && last === 200; n++) last = await status(fill(n));
    expect(last).toBe(507);
    expect(await status(send('/api/other'))).toBe(404);
  });
});
