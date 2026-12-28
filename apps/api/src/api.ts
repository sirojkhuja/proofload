import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { migrate, type Db } from './db.ts';
import { AccountFull, LIMITS, sync, syncRequestSchema } from './sync.ts';

type Credentials = { clientId: string; clientSecret: string };

export interface ApiOptions {
  db: Db;
  /** Where the site is, such as `https://proofload.vercel.app`. */
  origin: string;
  secret: string;
  providers: { github?: Credentials; google?: Credentials };
  /** Only for local development and tests. */
  extra?: Pick<BetterAuthOptions, 'emailAndPassword'>;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

/** The server's only job: sign-in, and keeping one copy of a learner's work. */
export function createApi({ db, origin, secret, providers, extra }: ApiOptions) {
  // The app never calls GitHub or Google after sign-in, so it does not keep their tokens.
  const noTokens = {
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  };
  const options = {
    baseURL: origin,
    secret,
    database: { db, type: 'postgres' },
    socialProviders: providers,
    ...extra,
    // Without this, only a new sign-in could delete an account.
    session: { freshAge: 0 },
    user: { deleteUser: { enabled: true } },
    databaseHooks: {
      user: {
        create: { before: async (user) => ({ data: { ...user, image: null } }) },
      },
      session: {
        create: {
          before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }),
        },
      },
      account: {
        create: { before: async (account) => ({ data: { ...account, ...noTokens } }) },
        update: { before: async (account) => ({ data: { ...account, ...noTokens } }) },
      },
    },
    // On by default, except where the library believes that it runs in a test.
    advanced: {
      disableOriginCheck: false,
      disableCSRFCheck: false,
      // Counts sign-ins for each visitor, in memory only. Vercel sets this header itself.
      ipAddress: { ipAddressHeaders: ['x-vercel-forwarded-for'] },
    },
    telemetry: { enabled: false },
  } satisfies BetterAuthOptions;
  const auth = betterAuth(options);

  const userOf = async (request: Request) => {
    // Most visitors have no account, so their visits never reach the database.
    if (!request.headers.get('cookie')?.includes('session_token')) return null;
    return (await auth.api.getSession({ headers: request.headers }))?.user ?? null;
  };

  async function handleSync(request: Request): Promise<Response> {
    if (request.headers.get('origin') !== origin) return json({ error: 'origin' }, 403);
    const user = await userOf(request);
    if (!user) return json({ error: 'signed_out' }, 401);
    const text = await request.text();
    if (text.length > LIMITS.requestBytes) return json({ error: 'too_large' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'invalid' }, 400);
    }
    const parsed = syncRequestSchema.safeParse(body);
    if (!parsed.success) return json({ error: 'invalid' }, 400);
    if (parsed.data.user !== user.id) return json({ error: 'signed_out' }, 401);
    try {
      return json(await sync(db, user.id, parsed.data));
    } catch (error) {
      if (error instanceof AccountFull) return json({ error: 'full' }, 507);
      throw error;
    }
  }

  async function handle(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    try {
      if (pathname.startsWith('/api/auth/')) return await auth.handler(request);
      if (pathname === '/api/me' && request.method === 'GET') {
        const user = await userOf(request);
        return json({
          providers: Object.keys(providers),
          user: user && { id: user.id, name: user.name, email: user.email },
        });
      }
      if (pathname === '/api/sync' && request.method === 'POST') return await handleSync(request);
      return json({ error: 'not_found' }, 404);
    } catch (error) {
      // The message can hold learner data, so only its type goes to the log.
      console.error(pathname, error instanceof Error ? error.name : 'unknown error');
      return json({ error: 'server' }, 500);
    }
  }
  return { handle, auth, migrate: () => migrate(db, options) };
}
export type Api = ReturnType<typeof createApi>;
