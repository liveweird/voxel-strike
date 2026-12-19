import type { VoxelWorld } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import golden from './fixtures/v110-generator-goldens.json';
import { LATEST_GENERATOR_VERSION, generateSortie, type GeneratedSortie } from '../src/index.js';

interface GeneratorSignature {
  readonly seed: number;
  readonly layout: 'crosswind' | 'crescent' | 'diagonal';
  readonly destroyTargets: readonly string[];
  readonly occupiedVoxels: number;
  readonly worldHash: number;
  readonly missionHash: number;
  readonly combatHash: number;
  readonly structuresHash: number;
  readonly structureCount: number;
  readonly structureCellCount: number;
}

describe('published generator 1.1.0 compatibility', () => {
  it('pins all nine layout and destroy-target branches to immutable signatures', () => {
    expect(golden.provenance).toEqual({
      sourceCommit: 'df07cf833f63215cfdba1be6cf7ac83ca0553bf6',
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.1.0',
      traversal: 'voxel-material-z-y-x',
      numericNormalizationDigits: 9,
      hash: 'fnv1a-uint32',
    });
    expect(golden.signatures).toHaveLength(9);

    for (const expected of golden.signatures) {
      expect(signature(generateSortie(expected.seed, LATEST_GENERATOR_VERSION))).toEqual(expected);
    }
  });
});

function signature(sortie: GeneratedSortie): GeneratorSignature {
  return {
    seed: sortie.mission.seed,
    layout: layoutFromSpawn(sortie),
    destroyTargets: destroyTargets(sortie),
    occupiedVoxels: sortie.world.getStats().occupiedVoxels,
    worldHash: worldHash(sortie.world),
    missionHash: canonicalHash(sortie.mission),
    combatHash: canonicalHash(sortie.combat),
    structuresHash: canonicalHash(sortie.structures),
    structureCount: sortie.structures.length,
    structureCellCount: sortie.structures.reduce((total, structure) => total + structure.cells.length, 0),
  };
}

function layoutFromSpawn(sortie: GeneratedSortie): GeneratorSignature['layout'] {
  const { x, z } = sortie.mission.spawnPosition;
  if (x > 90) return 'diagonal';
  return z > 80 ? 'crescent' : 'crosswind';
}

function destroyTargets(sortie: GeneratedSortie): readonly string[] {
  const objective = sortie.mission.objectives.find(({ type }) => type === 'destroy');
  if (objective?.type !== 'destroy') throw new Error('Expected generated destroy objective.');
  return objective.targetIds;
}

function worldHash(world: VoxelWorld): number {
  let hash = 0x811c_9dc5;
  for (let z = 0; z < world.dimensions.z; z += 1) {
    for (let y = 0; y < world.dimensions.y; y += 1) {
      for (let x = 0; x < world.dimensions.x; x += 1) {
        hash = Math.imul(hash ^ world.getVoxel(x, y, z), 0x0100_0193);
      }
    }
  }
  return hash >>> 0;
}

function canonicalHash(value: unknown): number {
  const text = canonicalJson(value);
  let hash = 0x811c_9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x0100_0193);
  }
  return hash >>> 0;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    const normalized = Number.isInteger(value) ? value : Number(value.toFixed(9));
    return JSON.stringify(Object.is(normalized, -0) ? 0 : normalized);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  throw new TypeError(`Unsupported canonical signature value ${typeof value}.`);
}
