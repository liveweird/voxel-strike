import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import { compile } from 'json-schema-to-typescript';

const packageRoot = resolve(import.meta.dirname, '..');
const schemaPath = resolve(packageRoot, 'schema/contracts.schema.json');
const outputPath = resolve(packageRoot, 'src/types.generated.ts');
const mode = process.argv[2];

if (mode !== '--write' && mode !== '--check') {
  console.error('Usage: node scripts/generate-types.mjs --write|--check');
  process.exit(1);
}

const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
const generated = await compile(schema, 'VoxelStrikeContracts', {
  bannerComment: [
    '/**',
    ' * Generated from schema/contracts.schema.json.',
    ' * Run `pnpm generate` to update this file.',
    ' * Do not edit by hand.',
    ' */',
  ].join('\n'),
  format: true,
  style: { singleQuote: true },
});

if (mode === '--write') {
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, generated, 'utf8');
  console.log(`Generated ${outputPath}`);
  process.exit(0);
}

let current;
try {
  current = await readFile(outputPath, 'utf8');
} catch {
  console.error('Generated contract types are missing. Run `pnpm generate`.');
  process.exit(1);
}

if (current !== generated) {
  console.error('Generated contract types are stale. Run `pnpm generate`.');
  process.exit(1);
}

console.log('Generated contract types match the canonical schema.');
