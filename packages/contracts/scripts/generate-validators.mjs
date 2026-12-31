import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import Ajv2020 from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';

const CONTRACT_NAMES = [
  'StableId',
  'FlightInput',
  'FlightCommand',
  'FlightSnapshot',
  'MaterialDefinition',
  'MissionDefinition',
  'GameEvent',
  'SortieInput',
  'SortieCommand',
  'PlayerResources',
  'VehicleHitBoxes',
  'ThreatSnapshot',
  'ProjectileSnapshot',
  'SupplySnapshot',
  'CombatSnapshot',
  'CombatEvent',
  'ObjectiveProgress',
  'SortieSnapshot',
  'SortieCompleted',
  'SortieEvent',
  'SortieCommandRun',
  'SortieSave',
];

const packageRoot = resolve(import.meta.dirname, '..');
const schemaPath = resolve(packageRoot, 'schema/contracts.schema.json');
const javascriptPath = resolve(packageRoot, 'src/validators.generated.js');
const declarationPath = resolve(packageRoot, 'src/validators.generated.d.ts');
const mode = process.argv[2];

if (mode !== '--write' && mode !== '--check') {
  console.error('Usage: node scripts/generate-validators.mjs --write|--check');
  process.exit(1);
}

const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
assertContractCoverage(schema);

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  strictNumbers: true,
  code: { source: true, esm: true, lines: true, optimize: 1 },
});
ajv.addSchema(schema);

const exportedReferences = Object.fromEntries(
  CONTRACT_NAMES.map((name) => [name, `${schema.$id}#/$defs/${name}`]),
);
const rawJavascript = standaloneCode(ajv, exportedReferences);
const javascript = normalizeStandaloneModule(rawJavascript);
const declaration = generateDeclaration();

if (mode === '--write') {
  await mkdir(dirname(javascriptPath), { recursive: true });
  await writeFile(javascriptPath, javascript, 'utf8');
  await writeFile(declarationPath, declaration, 'utf8');
  console.log(`Generated ${javascriptPath}`);
  console.log(`Generated ${declarationPath}`);
  process.exit(0);
}

await assertCurrent(javascriptPath, javascript, 'standalone contract validators');
await assertCurrent(declarationPath, declaration, 'standalone validator declarations');
console.log('Generated standalone validators match the canonical schema.');

function assertContractCoverage(value) {
  if (!value || typeof value !== 'object' || typeof value.$id !== 'string') {
    throw new TypeError('Contract schema must be an object with a string $id.');
  }
  const definitions = value.$defs ?? {};
  for (const name of CONTRACT_NAMES) {
    if (!(name in definitions)) throw new Error(`Contract validator list references missing $defs/${name}.`);
  }

  const publicDefinitions = Object.values(value.properties ?? {}).map((property) => {
    const reference = property?.$ref;
    const match =
      typeof reference === 'string' ? /^#\/\$defs\/([A-Za-z][A-Za-z0-9]*)$/.exec(reference) : null;
    if (!match) throw new Error(`Every public contract property must directly reference one $defs entry.`);
    return match[1];
  });
  const expectedPublicDefinitions = CONTRACT_NAMES.filter((name) => name !== 'StableId');
  const actual = [...new Set(publicDefinitions)].sort();
  const expected = [...expectedPublicDefinitions].sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Standalone contract coverage drifted. Expected [${expected.join(', ')}], found [${actual.join(', ')}].`,
    );
  }
}

function normalizeStandaloneModule(source) {
  const imports = [];
  const runtimeRequire =
    /const\s+([$_A-Za-z][$_A-Za-z0-9]*)\s*=\s*require\((["'])(ajv\/dist\/runtime\/[^"']+)\2\)\.default;\s*/g;
  const body = source.replace(runtimeRequire, (_statement, binding, _quote, rawSpecifier) => {
    const specifier = rawSpecifier.endsWith('.js') ? rawSpecifier : `${rawSpecifier}.js`;
    imports.push(
      `import ${binding}Module from '${specifier}';\nconst ${binding} = ${binding}Module.default ?? ${binding}Module;`,
    );
    return '';
  });

  if (/\brequire\s*\(/.test(body)) {
    throw new Error('Ajv standalone output contains an unsupported CommonJS require call.');
  }
  if (/\b(?:eval|Function)\s*\(/.test(body)) {
    throw new Error('Ajv standalone output contains dynamic code evaluation.');
  }

  const banner = [
    '/* eslint-disable */',
    '/**',
    ' * Generated from schema/contracts.schema.json by scripts/generate-validators.mjs.',
    ' * Do not edit by hand. This module must remain CSP-safe and deterministic.',
    ' */',
  ].join('\n');
  return `${banner}\n${imports.join('\n')}\n${body.trim()}\n`;
}

function generateDeclaration() {
  const exports = CONTRACT_NAMES.map(
    (name) => `export const ${name}: StandaloneValidator<Contracts.${name}>;`,
  ).join('\n');
  return `/**
 * Generated from schema/contracts.schema.json by scripts/generate-validators.mjs.
 * Do not edit by hand.
 */
import type * as Contracts from './types.generated.js';

export interface StandaloneValidationIssue {
  readonly instancePath: string;
  readonly message?: string;
}

export interface StandaloneValidator<T = unknown> {
  (value: unknown): value is T;
  readonly errors: readonly StandaloneValidationIssue[] | null;
}

${exports}
`;
}

async function assertCurrent(path, expected, description) {
  let current;
  try {
    current = await readFile(path, 'utf8');
  } catch {
    console.error(`Generated ${description} are missing. Run \`pnpm generate\`.`);
    process.exit(1);
  }
  if (current !== expected) {
    console.error(`Generated ${description} are stale. Run \`pnpm generate\`.`);
    process.exit(1);
  }
}
