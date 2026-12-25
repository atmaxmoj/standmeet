import { readFileSync } from 'node:fs';

import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// SITE —— what the instance serves to its pages: the SDK and React, by import name
// (sdk/packages/react/site/build.mjs). A page keeps these as imports and carries no copy, so it runs
// on the SDK of the release that serves it.
interface Site { id: string; stylesheet: string; imports: Record<string, string> }
const SITE = JSON.parse(
  readFileSync(new URL('./node_modules/@standmeet/site/site.json', import.meta.url), 'utf8'),
) as Site;

// BUILT_SHEET —— a stylesheet link this build wrote into the page.
const BUILT_SHEET = /<link rel="stylesheet"[^>]*href="\.\/assets\/[^>]*>/g;

// siteModules —— the page's side of that dependency:
//   · the import map, so the browser finds the modules, and a preload for each one the page uses;
//   · the SDK's stylesheet, between the theme and the owner's own CSS (the order it has always had);
//   · a check of every name the page imports. The bundler does not look inside an external module, so
//     without it a misspelt name would build, and then stop the page in the reader's browser.
function siteModules(): Plugin {
  const used = new Set<string>();
  return {
    name: 'standmeet-site-modules',
    async generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        for (const [module, names] of Object.entries(chunk.importedBindings)) {
          if (!(module in SITE.imports)) continue;
          used.add(module);
          if (module === '@standmeet/site') continue;
          const has = await import(module) as Record<string, unknown>;
          const missing = names.filter((n) => n !== '*' && n !== 'default' && !(n in has));
          if (missing.length > 0) this.error(`"${missing.join('", "')}" is not exported by "${module}"`);
        }
      }
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const map = `<script type="importmap">${JSON.stringify({ imports: SITE.imports })}</script>`;
        const preloads = [...used].map((m) => `<link rel="modulepreload" href="${SITE.imports[m]}">`);
        const sheets = html.match(BUILT_SHEET) ?? [];
        const theme = sheets.filter((s) => s.includes('/theme-'));
        const owners = sheets.filter((s) => !s.includes('/theme-'));
        const ordered = [...theme, `<link rel="stylesheet" href="${SITE.stylesheet}">`, ...owners];
        return html
          .replace(BUILT_SHEET, '')
          .replace('<head>', () => `<head>${map}${preloads.join('')}`)
          .replace('</head>', () => `${ordered.join('')}</head>`);
      },
    },
  };
}

// base='./' lets the dist work under any URL prefix the backend uses.
// tailwindcss(): every owner page gets the StandMeet design system (tokens + fonts) via
// src/theme.css, so a microsite can be styled exactly like the app rather than starting bare.
export default defineConfig({
  plugins: [react(), tailwindcss(), siteModules()],
  base: './',
  define: { __SITE_ID__: JSON.stringify(SITE.id) },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: {
      external: Object.keys(SITE.imports),
      // The theme in a file of its own, so the SDK's stylesheet can go right after it.
      output: { manualChunks: (id) => (id.endsWith('/src/theme.css') ? 'theme' : undefined) },
    },
  },
});
