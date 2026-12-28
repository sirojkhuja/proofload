import { attachDatabasePool } from '@vercel/functions';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { createApi, type Api } from './api.ts';

const { env } = process;

const credentials = (name: 'GITHUB' | 'GOOGLE') => {
  const clientId = env[`${name}_CLIENT_ID`];
  const clientSecret = env[`${name}_CLIENT_SECRET`];
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
};

function start(): Api | null {
  // Preview deployments have no database, and the site then hides everything about accounts.
  if (!env.DATABASE_URL || !env.BETTER_AUTH_SECRET || !env.SITE_URL) return null;
  const pool = new Pool({ connectionString: env.DATABASE_URL, max: 5 });
  pool.on('error', (error) => console.error('database connection', error.name));
  attachDatabasePool(pool);
  const github = credentials('GITHUB');
  const google = credentials('GOOGLE');
  return createApi({
    db: new Kysely({ dialect: new PostgresDialect({ pool }) }),
    origin: env.SITE_URL,
    secret: env.BETTER_AUTH_SECRET,
    providers: { ...(github && { github }), ...(google && { google }) },
  });
}
const api = start();

/** Creates missing tables. The build calls it before a new version goes live. */
export async function prepare(): Promise<void> {
  await api?.migrate();
}

/** Resolves when the sign-in library has loaded all its parts. The build checks that it does. */
export const ready = async (): Promise<boolean> => !!(await api?.auth.$context);

const off = (request: Request) =>
  new URL(request.url).pathname === '/api/me'
    ? Response.json({ providers: [], user: null })
    : Response.json({ error: 'not_found' }, { status: 404 });

export default { fetch: (request: Request) => (api ? api.handle(request) : off(request)) };
