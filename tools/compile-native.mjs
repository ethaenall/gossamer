// Full-scene parity runs use the independent, unproved execution path.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export function compileNative(root, name, source, output) {
  const libs = [
    'core',
    'os,core',
    'global,core',
    'access,core,os',
    'alloc,core,global',
    'heap,core,os,access,alloc',
    'std,core,os,access,heap,global,alloc',
  ];
  const deps = libs.map((spec) => {
    const name = spec.split(',')[0];
    return name + '=library/' + name + '/src/lib.rt' + spec.slice(name.length);
  });
  // The macOS port builds at the checkout root, Open Rattle under rattle/.
  const bin = [root + '/build/rattle', root + '/rattle/build/rattle'].find((v) => existsSync(v));
  execFileSync(
    bin ?? root + '/build/rattle',
    [
      'build',
      '--unproved',
      '--target',
      process.env.RATTLE_TARGET ?? 'arm64-macos',
      '-O3',
      '--whole-program',
      '--no-fallback',
      '--threads',
      '2',
      '--crate-name',
      name,
      '--output',
      output,
      '--library-crates',
      libs.map((v) => v.split(',')[0]).join(','),
      ...deps,
      name + '=' + source + ',core,os,std',
    ],
    {
      cwd: root + '/rattle',
      stdio: 'inherit',
      env: { ...process.env, ANTT_CACHE_DIR: resolve('.build/native-cache') },
    },
  );
}
