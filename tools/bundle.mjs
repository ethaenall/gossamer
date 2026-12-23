// Inline the exact Vite output for a portable, network-free file:// build.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const read = (name) => readFileSync(name, 'utf8');
const moon = process.argv.includes('--moonfall');
const name = moon ? 'Moonfall' : 'Gossamer';
const dir = moon ? '.build/moonfall/' : 'dist/';
const html = read(dir + (moon ? 'moonfall.html' : 'index.html'));
const kernel = readFileSync(dir + (moon ? 'ocean.wasm' : 'solver.wasm')).toString('base64');
const page = html
  .replace(
    '<head>',
    () => '<head><meta name="kernel" content="data:application/wasm;base64,' + kernel + '">',
  )
  .replace(
    /<link rel="stylesheet"[^>]+href="\.\/([^"]+)">/,
    (_, css) => '<style>' + read(dir + css) + '</style>',
  )
  .replace(
    /<script type="module"[^>]+src="\.\/([^"]+)"><\/script>/,
    (_, js) =>
      '<script type="module">\n/*\n' +
      read('node_modules/three/LICENSE') +
      '\n*/\n' +
      read(dir + js).replace(/<\/script/gi, '<\\/script') +
      '\n</script>',
  );
assert.ok(page.includes('<style>') && page.includes('<script type="module">'));
assert.ok(!page.includes('src="./assets/'));
writeFileSync('dist/' + name + '.html', page);
console.log('Open dist/' + name + '.html in a WebGL 2 browser.');
if (process.argv.includes('--zip')) {
  execFileSync('python3', [
    '-c',
    `
import zipfile, pathlib
with zipfile.ZipFile('docs/${name}.zip','w') as z:
    for path in ['dist/${name}.html','LICENSE']:
        f=pathlib.Path(path)
        z.writestr(zipfile.ZipInfo(f.name),f.read_bytes(),zipfile.ZIP_DEFLATED)
`,
  ]);
}
