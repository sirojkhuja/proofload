import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createDevApi } from '@proofload/api/dev';
import react from '@vitejs/plugin-react';
import { toNodeHandler } from 'better-auth/node';
import { defineConfig, type Connect, type Plugin } from 'vite';
import { siteLanguages, type Page, type SiteLanguage } from './pages.ts';

const base = process.env.BASE_PATH ?? '/';
const site = process.env.SITE_URL ?? 'http://localhost:4173';
/** The address for search engines and shared links. An old site points to the new one. */
const address = process.env.VITE_MOVED_TO || site + base;

// The page may only talk to itself and to the AI provider the learner chooses to use.
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "worker-src 'self'",
  "connect-src 'self' https://api.anthropic.com",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const [english] = siteLanguages;

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/** Tells search engines which pages are the same page in another language. */
const alternates = (path: string) =>
  [...siteLanguages, { prefix: '', locale: 'x-default' }]
    .map(
      ({ prefix, locale }) =>
        `<link rel="alternate" hreflang="${locale}" href="${address}${prefix}${path}" />`,
    )
    .join('\n    ');

function render(html: string, page: Page, language: SiteLanguage): string {
  const url = `${address}${language.prefix}${page.path}`;
  const head = `<title>${escape(page.title)}</title>
    <meta name="description" content="${escape(page.description)}" />
    <link rel="canonical" href="${url}" />
    ${alternates(page.path)}
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escape(page.title)}" />
    <meta property="og:description" content="${escape(page.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${address}social.png" />
    <meta property="og:image:alt" content="Proofload: learn system design by testing it" />
    <meta name="twitter:card" content="summary_large_image" />`;
  return html
    .replace('<!--head-->', head)
    .replace('<html lang="en">', `<html lang="${language.locale}">`);
}

function staticPages(): Plugin {
  let outDir = '';
  return {
    name: 'proofload-static-pages',
    configResolved: (config) => {
      outDir = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html, { server }) =>
        server
          ? render(html, english.pages[0], english)
          : html.replace(
              '<meta charset="utf-8" />',
              `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
            ),
    },
    writeBundle(_options, bundle) {
      const index = bundle['index.html'];
      if (index?.type !== 'asset') return;
      const template = String(index.source);
      for (const language of siteLanguages) {
        for (const page of language.pages) {
          const folder = join(outDir, language.prefix, page.path);
          mkdirSync(folder, { recursive: true });
          writeFileSync(join(folder, 'index.html'), render(template, page, language));
        }
      }
      const missing = { path: '', title: 'Page not found | Proofload', description: '' };
      writeFileSync(join(outDir, '404.html'), render(template, missing, english));
      const urls = siteLanguages
        .flatMap(({ prefix, pages }) =>
          pages.map((p) => `  <url><loc>${address}${prefix}${p.path}</loc></url>`),
        )
        .join('\n');
      writeFileSync(
        join(outDir, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      );
    },
  };
}

/** Adds accounts to `pnpm dev` and `pnpm preview`, with a database in memory. */
function localAccounts(): Plugin {
  let api: ReturnType<typeof createDevApi> | undefined;
  const serve: Connect.NextHandleFunction = (request, response, next) => {
    if (!request.url?.startsWith('/api/')) return next();
    api ??= createDevApi(`http://${request.headers.host}`);
    api.then(({ handle }) => toNodeHandler(handle)(request, response)).catch(next);
  };
  return {
    name: 'proofload-local-accounts',
    configureServer: ({ middlewares }) => void middlewares.use(serve),
    configurePreviewServer: ({ middlewares }) => void middlewares.use(serve),
  };
}

export default defineConfig(({ command }) => ({
  base,
  // A static host has no server for accounts, so that build does not mention them.
  define: {
    'import.meta.env.VITE_ACCOUNTS': JSON.stringify(
      command === 'serve' || process.env.ACCOUNTS === 'true',
    ),
  },
  plugins: [react(), staticPages(), localAccounts()],
  worker: { format: 'es' },
  build: { target: 'es2023', chunkSizeWarningLimit: 900 },
}));
