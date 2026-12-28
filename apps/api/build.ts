// Builds the site and the API for Vercel: https://vercel.com/docs/build-output-api
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = join(import.meta.dirname, '../..');
const output = join(root, '.vercel/output');
const { env } = process;
const site =
  env.SITE_URL ?? `https://${env.VERCEL_PROJECT_PRODUCTION_URL ?? env.VERCEL_URL ?? 'localhost'}`;
const write = (path: string, data: unknown) =>
  writeFileSync(join(output, path), JSON.stringify(data, null, 2));

rmSync(output, { recursive: true, force: true });
mkdirSync(join(output, 'functions/api.func'), { recursive: true });

execFileSync('pnpm', ['--filter', '@proofload/web', 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...env, ACCOUNTS: 'true', BASE_PATH: '/', SITE_URL: site },
});
cpSync(join(root, 'apps/web/dist'), join(output, 'static'), { recursive: true });

await build({
  root: import.meta.dirname,
  configFile: false,
  logLevel: 'warn',
  ssr: { noExternal: true, external: ['pg-native'] },
  build: {
    ssr: 'src/vercel.ts',
    target: 'node22',
    outDir: join(output, 'functions/api.func'),
    rollupOptions: { output: { entryFileNames: 'index.mjs', chunkFileNames: '[name]-[hash].mjs' } },
  },
});
write('functions/api.func/.vc-config.json', {
  runtime: 'nodejs24.x',
  // Next to the database.
  regions: ['fra1'],
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  maxDuration: 15,
});

const headers = {
  // The page sets the rest of its policy itself, so it is the same on every host.
  'content-security-policy': "frame-ancestors 'none'",
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
};
write('config.json', {
  version: 3,
  routes: [
    { src: '/.*', headers, continue: true },
    { src: '/api/.*', dest: '/api' },
    // Every page is a folder, so its address ends with a slash.
    { src: '^/((?:[^/.]+/)*[^/.]+)$', status: 308, headers: { location: '/$1/' } },
    {
      src: '/assets/.*',
      headers: { 'cache-control': 'public, max-age=31536000, immutable' },
      continue: true,
    },
    { handle: 'filesystem' },
    { src: '/.*', status: 404, dest: '/404.html' },
  ],
});

/** Vercel does not guess the module format of a `.js` file, so this check must not either. */
const STRICT = ['--no-experimental-detect-module'];

/**
 * Starts the function the way Vercel does: alone in a folder, with every variable set. This stops a
 * version that cannot start from going live.
 */
function tryFunction(): void {
  const folder = mkdtempSync(join(tmpdir(), 'proofload-api-'));
  try {
    cpSync(join(output, 'functions/api.func'), folder, { recursive: true });
    const script = `
      const { default: api, ready } = await import('./index.mjs');
      const answer = await api.fetch(new Request('https://example.com/api/me'));
      const { providers } = await answer.json();
      if (providers.join() !== 'github,google' || !(await ready())) throw new Error('not ready');
      process.exit(0);`;
    execFileSync(process.execPath, [...STRICT, '--input-type=module', '--eval', script], {
      cwd: folder,
      stdio: ['ignore', 'inherit', 'inherit'],
      timeout: 30_000,
      env: {
        PATH: env.PATH,
        SITE_URL: 'https://example.com',
        DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none',
        BETTER_AUTH_SECRET: 'only-for-this-check-0123456789abcdef',
        GITHUB_CLIENT_ID: 'x',
        GITHUB_CLIENT_SECRET: 'x',
        GOOGLE_CLIENT_ID: 'x',
        GOOGLE_CLIENT_SECRET: 'x',
      },
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
tryFunction();

if (env.VERCEL_ENV === 'production') {
  const entry = pathToFileURL(join(output, 'functions/api.func/index.mjs')).href;
  const { prepare } = (await import(entry)) as { prepare: () => Promise<void> };
  await prepare();
  process.exit(0);
}
