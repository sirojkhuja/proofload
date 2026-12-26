import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { pages, type Page } from './pages.ts';

const base = process.env.BASE_PATH ?? '/';
const site = process.env.SITE_URL ?? 'http://localhost:4173';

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

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

function render(html: string, page: Page): string {
  const url = `${site}${base}${page.path}`;
  const head = `<title>${escape(page.title)}</title>
    <meta name="description" content="${escape(page.description)}" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escape(page.title)}" />
    <meta property="og:description" content="${escape(page.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${site}${base}social.png" />
    <meta property="og:image:alt" content="Proofload: learn system design by testing it" />
    <meta name="twitter:card" content="summary_large_image" />`;
  return html.replace('<!--head-->', head);
}

function staticPages(): Plugin {
  let outDir = '';
  return {
    name: 'proofload-static-pages',
    configResolved: (config) => {
      outDir = join(config.root, config.build.outDir);
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html, { server }) =>
        server
          ? render(html, pages[0])
          : html.replace(
              '<meta charset="utf-8" />',
              `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
            ),
    },
    writeBundle(_options, bundle) {
      const index = bundle['index.html'];
      if (index?.type !== 'asset') return;
      const template = String(index.source);
      for (const page of pages) {
        mkdirSync(join(outDir, page.path), { recursive: true });
        writeFileSync(join(outDir, page.path, 'index.html'), render(template, page));
      }
      const missing = { path: '', title: 'Page not found | Proofload', description: '' };
      writeFileSync(join(outDir, '404.html'), render(template, missing));
      const urls = pages.map((p) => `  <url><loc>${site}${base}${p.path}</loc></url>`).join('\n');
      writeFileSync(
        join(outDir, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      );
    },
  };
}

export default defineConfig({
  base,
  plugins: [react(), staticPages()],
  worker: { format: 'es' },
  build: { target: 'es2023', chunkSizeWarningLimit: 900 },
});
