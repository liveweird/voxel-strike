import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import contractsSchema from '../schema/contracts.schema.json';
import { CONTRACT_SCHEMA_ID } from '../src/conventions.js';
import { CONTRACT_NAMES, validateContract } from '../src/validation.js';
import * as standaloneValidators from '../src/validators.generated.js';

const generatedPath = resolve(import.meta.dirname, '../src/validators.generated.js');

describe('standalone contract validator generation', () => {
  it('exports exactly one validator for every explicit contract boundary', () => {
    expect(CONTRACT_SCHEMA_ID).toBe(contractsSchema.$id);
    const expected = [
      'StableId',
      ...Object.values(contractsSchema.properties).map(({ $ref }) => $ref.split('/').at(-1)!),
    ].sort();
    expect(Object.keys(standaloneValidators).sort()).toEqual(expected);
    expect([...CONTRACT_NAMES].sort()).toEqual(expected);
    expect(new Set(CONTRACT_NAMES).size).toBe(CONTRACT_NAMES.length);
  });

  it('contains static ESM helper imports and no runtime code generation', () => {
    const source = readFileSync(generatedPath, 'utf8');
    expect(source).not.toMatch(/\brequire\s*\(/);
    expect(source).not.toMatch(/\b(?:eval|Function)\s*\(/);
    expect(source).not.toContain('ajv/dist/2020');
    expect(source).toMatch(/from 'ajv\/dist\/runtime\/.+\.js';/);
  });

  it('loads and validates while the Function constructor is blocked', () => {
    const moduleUrl = pathToFileURL(generatedPath).href;
    const script = `
      globalThis.Function = () => { throw new Error('dynamic code generation attempted'); };
      const validators = await import(${JSON.stringify(moduleUrl)});
      if (!validators.StableId('valid-id')) process.exit(2);
      if (validators.StableId('Not Valid')) process.exit(3);
      if (!validators.FlightInput({
        move: { x: 0, z: 0 }, aim: { x: 0, z: 0 }, hover: false,
        firePrimary: false, fireSecondary: false, interact: false
      })) process.exit(4);
    `;
    expect(() =>
      execFileSync(process.execPath, ['--input-type=module', '--eval', script], { stdio: 'pipe' }),
    ).not.toThrow();
  });

  it('preserves strict-number behavior through the public validation boundary', () => {
    expect(
      validateContract('FlightInput', {
        move: { x: Number.NaN, z: 0 },
        aim: { x: 0, z: 0 },
        hover: false,
        firePrimary: false,
        fireSecondary: false,
        interact: false,
      }),
    ).toBe(false);
  });
});
