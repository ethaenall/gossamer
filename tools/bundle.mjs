// Inline the exact Vite output for a portable, network-free file:// build.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const read = (name) => readFileSync(name, 'utf8');
const html = read('dist/index.html');
const kernel = readFileSync('dist/solver.wasm').toString('base64');
const page = html
  .replace(
    '<head>',
    () => '<head><meta name="kernel" content="data:application/wasm;base64,' + kernel + '">',
  )
  .replace(
    /<link rel="stylesheet"[^>]+href="\.\/([^"]+)">/,
    (_, css) => '<style>' + read('dist/' + css) + '</style>',
  )
  .replace(
    /<script type="module"[^>]+src="\.\/([^"]+)"><\/script>/,
    (_, js) =>
      '<script type="module">\n/*\n' +
      read('node_modules/three/LICENSE') +
      '\n*/\n' +
      read('dist/' + js).replace(/<\/script/gi, '<\\/script') +
      '\n</script>',
  );
assert.ok(page.includes('<style>') && page.includes('<script type="module">'));
assert.ok(!page.includes('src="./assets/'));
writeFileSync('dist/Gossamer.html', page);
console.log('Open dist/Gossamer.html in a WebGL 2 browser.');
if (process.argv.includes('--zip')) {
  execFileSync('python3', [
    '-c',
    `
import zipfile, pathlib
with zipfile.ZipFile('docs/Gossamer.zip','w') as z:
    for path in ['dist/Gossamer.html','LICENSE']:
        f=pathlib.Path(path)
        z.writestr(zipfile.ZipInfo(f.name),f.read_bytes(),zipfile.ZIP_DEFLATED)
`,
  ]);
}
