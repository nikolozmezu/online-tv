import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, cp, copyFile, readFile, writeFile } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await cp('public', 'dist', { recursive: true });
await Promise.all([
  copyFile('.cache/guide.json', 'dist/guide.json'),
  copyFile('node_modules/@fontsource-variable/noto-sans-georgian/files/noto-sans-georgian-georgian-wght-normal.woff2', 'dist/ka.woff2'),
  copyFile('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', 'dist/latin.woff2'),
]);
const licenses = await Promise.all(['@fontsource-variable/noto-sans-georgian', '@fontsource-variable/manrope', 'hls.js'].map(
  async name => name + '\n\n' + await readFile('node_modules/' + name + '/LICENSE', 'utf8')));
await writeFile('dist/third-party.txt', licenses.join('\n\n'));

await build({
  entryPoints: ['src/app.js', 'src/app.css'],
  bundle: true, minify: true, target: 'es2018', logLimit: 4,
  format: 'iife', outdir: 'dist', charset: 'utf8',
  external: ['*.woff2', '*.webp'], logLevel: 'info',
});

// TV browsers can cache their bundles independently of the page. Keep every
// deployment's HTML, scripts and styles together without invalidating the guide.
let html = await readFile('public/index.html', 'utf8');
for (const asset of ['app.js', 'app.css']) {
  const data = await readFile('dist/' + asset);
  const revision = createHash('sha256').update(data).digest('hex').slice(0, 12);
  html = html.replace('./' + asset + '"', './' + asset + '?v=' + revision + '"');
}
await writeFile('dist/index.html', html);
