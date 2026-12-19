import type { VoxelWorld } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import golden from './fixtures/v120-generator-goldens.json';
import { LATEST_GENERATOR_VERSION, generateSortie, type GeneratedSortie } from '../src/index.js';

interface GeneratorSignature {
  readonly seed: number;
  readonly layout: 'crosswind' | 'crescent' | 'diagonal';
  readonly destroyTargets: readonly string[];
  readonly patrolWaypoints: readonly string[];
  readonly occupiedVoxels: number;
  readonly worldHash: number;
  readonly missionHash: number;
  readonly combatHash: number;
  readonly structuresHash: number;
  readonly structureCount: number;
  readonly structureCellCount: number;
}

describe('published generator 1.2.0 compatibility', () => {
  it('pins all nine layout and destroy-target branches, including patrol routes', () => {
    expect(golden.provenance).toEqual({
      sourceCommit: '037760f6a2158b9288f0bce943f17d860a3cd3ae',
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.2.0',
      traversal: 'voxel-material-z-y-x',
      numericNormalizationDigits: 9,
      hash: 'fnv1a-uint32',
    });
    expect(LATEST_GENERATOR_VERSION).toBe('1.2.0');
    expect(golden.signatures).toHaveLength(9);

    for (const expected of golden.signatures) {
      expect(signature(generateSortie(expected.seed, LATEST_GENERATOR_VERSION))).toEqual(expected);
    }
  });
});

export function signature(sortie: GeneratedSortie): GeneratorSignature {
  const patrol = sortie.combat.threats?.find(({ id }) => id === 'patrol-scout');
  if (patrol?.patrol === undefined) throw new Error('Expected generated patrol scout.');
  return {
    seed: sortie.mission.seed,
    layout: layoutFromSpawn(sortie),
    destroyTargets: destroyTargets(sortie),
    patrolWaypoints: patrol.patrol.waypoints.map(({ x, z }) => `${x},${z}`),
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
  return JSON.stringify(normalize(value));
}

function normalize(value: unknown): unknown {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : Number(value.toFixed(9));
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, normalize(nested)]),
    );
  }
  return value;
}
