import { PGlite } from '@electric-sql/pglite';
import { Kysely, PGliteDialect } from 'kysely';
import { createApi, type Api } from './api.ts';
import type { Db } from './db.ts';

/**
 * Accounts for local development and tests. The database lives in memory, and both buttons sign in
 * at once as a made-up learner. This file is never part of a deployment.
 */
export async function createDevApi(origin: string): Promise<Api & { db: Db }> {
  const db: Db = new Kysely({ dialect: new PGliteDialect({ pglite: new PGlite() }) });
  const fake = { clientId: 'dev', clientSecret: 'dev' };
  const api = createApi({
    db,
    origin,
    secret: 'only-for-local-development-0123456789',
    providers: { github: fake, google: fake },
    extra: { emailAndPassword: { enabled: true } },
  });
  await api.migrate();

  const handle = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname === '/api/auth/sign-in/social') {
      const { provider, callbackURL } = (await request.json()) as Record<string, string>;
      const to = new URLSearchParams({ provider, callbackURL });
      return Response.json({ url: `${origin}/api/dev/sign-in?${to}`, redirect: true });
    }
    if (url.pathname === '/api/dev/sign-in') {
      const { provider = 'github', callbackURL = '/' } = Object.fromEntries(url.searchParams);
      const body = { email: `${provider}@example.com`, password: 'local-password' };
      const signedIn = await api.auth.api
        .signInEmail({ body, returnHeaders: true })
        .catch(() =>
          api.auth.api.signUpEmail({ body: { ...body, name: 'Ada' }, returnHeaders: true }),
        );
      const headers = new Headers({ location: callbackURL });
      for (const cookie of signedIn.headers.getSetCookie()) headers.append('set-cookie', cookie);
      return new Response(null, { status: 302, headers });
    }
    return api.handle(request);
  };
  return { ...api, handle, db };
}
