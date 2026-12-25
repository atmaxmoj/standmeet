// build.mjs —— the SDK as the SITE serves it to its microsites (dist-site/, copied to app/public/sdk).
//
// A microsite carries no copy of the SDK: `import … from '@standmeet/sdk'` stays an import in the
// built page, and the browser takes the module from the instance through the import map this build
// writes. So a page runs on the SDK of the release that is serving it, and an upgrade reaches every
// page without building one (docs/design/microsites-mount-corpus-and-code.md §7.A).
//
// React is served the same way: the page and the SDK must run on one React.
//
// Output:
//   <name>.js            one stable file per specifier; chunk-*.js, *-HASH.js behind them
//   standmeet-sdk.css    the SDK's stylesheet, and its fonts
//   site.json            { id, imports, stylesheet }: what the microsite builder leaves out of a page
//
// **exports.json is the contract with every page already built.** A page asks for a name when it
// opens; a name that is gone stops that page. So this build fails when the two differ: a new name is
// added to the file, and a removed one shows as a removed line in the diff.

import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { build } from 'tsup';

// Before React is loaded below: its production build has other export names than the dev one.
process.env.NODE_ENV = 'production';

const PKG = join(import.meta.dirname, '..');
const OUT = join(PKG, 'dist-site');
const ENTRIES = join(OUT, '.entries');
const CONTRACT = join(import.meta.dirname, 'exports.json');
const URL_BASE = '/sdk/';
const STYLESHEET = 'standmeet-sdk.css';
// SITE —— the module that says which SDK this is; a page compares it with the one it was
// prerendered with (builder/template/src/main.tsx).
const SITE = '@standmeet/site';

const REACT = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'];
const OURS = ['@standmeet/sdk', '@standmeet/sdk-core', '@standmeet/agent-core'];

const fileOf = (specifier) => specifier.replace('@', '').replaceAll('/', '-');
const require = createRequire(import.meta.url);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(ENTRIES, { recursive: true });

// React is CommonJS: its names have to be written out for an ES module to export them, and a wrapped
// CommonJS package reads it through the default export.
for (const spec of REACT) {
  const names = Object.keys(require(spec)).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n) && n !== 'default');
  writeFileSync(join(ENTRIES, `${fileOf(spec)}.js`),
    `export { default } from '${spec}';\nexport { ${names.join(', ')} } from '${spec}';\n`);
}
const SDK_DIST = join(PKG, 'dist', 'index.js');
const sourceOf = (spec) => (spec === '@standmeet/sdk' ? SDK_DIST : spec);
for (const spec of OURS) {
  writeFileSync(join(ENTRIES, `${fileOf(spec)}.js`), `export * from '${sourceOf(spec)}';\n`);
}

await checkContract();

await build({
  config: false,
  entry: Object.fromEntries([...REACT, ...OURS].map((s) => [fileOf(s), join(ENTRIES, `${fileOf(s)}.js`)])),
  outDir: OUT,
  format: ['esm'],
  platform: 'browser',
  target: 'es2022',
  splitting: true,
  minify: true,
  treeshake: false,
  clean: false,
  silent: true,
  noExternal: [/.*/],
  outExtension: () => ({ js: '.js' }),
  define: { 'process.env.NODE_ENV': '"production"' },
});
rmSync(ENTRIES, { recursive: true, force: true });

for (const f of readdirSync(join(PKG, 'dist'))) {
  if (/\.(woff2?|ttf)$/.test(f)) copyFileSync(join(PKG, 'dist', f), join(OUT, f));
}
copyFileSync(join(PKG, 'dist', 'index.css'), join(OUT, STYLESHEET));

const id = contentID();
writeFileSync(join(OUT, `${fileOf(SITE)}.js`), `export const id = '${id}';\n`);
writeFileSync(join(OUT, 'site.json'), `${JSON.stringify({
  id,
  stylesheet: URL_BASE + STYLESHEET,
  imports: Object.fromEntries([...REACT, ...OURS, SITE].map((s) => [s, `${URL_BASE}${fileOf(s)}.js`])),
}, null, 2)}\n`);
console.log(`[sdk-site] dist-site ready (${id})`);

// contentID —— from the files themselves: the same SDK has the same id on whichever machine built it
// (the app image and the builder image are built apart).
function contentID() {
  const hash = createHash('sha256');
  const files = readdirSync(OUT, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
  for (const f of files.sort()) hash.update(f).update(readFileSync(join(OUT, f)));
  return hash.digest('hex').slice(0, 12);
}

async function checkContract() {
  const now = {};
  for (const spec of OURS) {
    const mod = await import(spec === '@standmeet/sdk' ? pathToFileURL(SDK_DIST).href : spec);
    now[spec] = Object.keys(mod).sort();
  }
  if (process.argv.includes('--write-exports')) {
    writeFileSync(CONTRACT, `${JSON.stringify(now, null, 2)}\n`);
    return;
  }
  const contract = JSON.parse(readFileSync(CONTRACT, 'utf8'));
  const wrong = OURS.flatMap((spec) => {
    const [was, is] = [new Set(contract[spec]), new Set(now[spec])];
    return [
      ...[...was].filter((n) => !is.has(n))
        .map((n) => `  ${spec} no longer exports ${n}: every live page that imports it stops. Keep it.`),
      ...[...is].filter((n) => !was.has(n))
        .map((n) => `  ${spec} exports ${n}, which site/exports.json does not list. Add it.`),
    ];
  });
  if (wrong.length === 0) return;
  console.error(`[sdk-site] the SDK and site/exports.json differ:\n${wrong.join('\n')}`);
  process.exit(1);
}
