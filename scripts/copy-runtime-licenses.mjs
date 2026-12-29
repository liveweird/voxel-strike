import { copyFile, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const game = resolve(root, 'apps/game');
const ajv = resolve(root, 'packages/contracts/node_modules/ajv');
const requireFromAjv = createRequire(resolve(await realpath(ajv), 'package.json'));
const fastDeepEqual = dirname(requireFromAjv.resolve('fast-deep-equal'));
const dist = resolve(game, 'dist');
const destination = resolve(dist, 'third-party');

// Packages whose code is included in the static browser build, including the
// runtime helper used by the standalone Ajv validators.
const dependencies = [
  { directory: resolve(game, 'node_modules/@babylonjs/core'), files: ['license.md', 'NOTICE.md'] },
  { directory: resolve(game, 'node_modules/@babylonjs/havok'), files: ['LICENSE'] },
  { directory: resolve(game, 'node_modules/@babylonjs/loaders'), files: ['license.md'] },
  { directory: ajv, files: ['LICENSE'] },
  { directory: fastDeepEqual, files: ['LICENSE'] },
];

await mkdir(destination, { recursive: true });
await copyFile(resolve(root, 'LICENSE'), resolve(dist, 'LICENSE'));
const notices = [
  'Voxel Strike runtime components',
  '',
  'The following notices are copied from the exact installed packages.',
];
for (const dependency of dependencies) {
  const metadata = JSON.parse(await readFile(resolve(dependency.directory, 'package.json'), 'utf8'));
  const name = metadata.name.replace(/^@/, '').replaceAll('/', '-');
  notices.push('', `${metadata.name} ${metadata.version} (${metadata.license})`);
  for (const file of dependency.files) {
    const target = `${name}-${file}`;
    await copyFile(resolve(dependency.directory, file), resolve(destination, target));
    notices.push(`  ${target}`);
  }
}
await writeFile(resolve(destination, 'README.txt'), `${notices.join('\n')}\n`, 'utf8');
console.log(`Copied the project license and ${dependencies.length} runtime component notices into dist.`);
