import type { MissionDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
import { StructureSupport, applyBlast } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import golden from './fixtures/detailed-resolution-generator-goldens.json';
import { generatorSignature } from './generator-signature.test-helper.js';
import {
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  DETAIL_HALF_GENERATOR_VERSION,
  DETAIL_QUARTER_GENERATOR_VERSION,
  HALF_RESOLUTION_GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  QUARTER_RESOLUTION_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
} from '../src/index.js';

describe('detailed fine-resolution desert generation', () => {
  it('adds supported destructible building detail to the latest half-unit sortie', () => {
    const base = generateSortie(43, HALF_RESOLUTION_GENERATOR_VERSION);
    const detailed = generateSortie(43, DETAIL_HALF_GENERATOR_VERSION);

    expect(LATEST_GENERATOR_VERSION).toBe(DESERT_DETAIL_FINE_GENERATOR_VERSION);
    expect(detailed.mission.id).toBe('desert-sortie-v16-0000002b');
    expect(detailed.mission.source).toMatchObject({ generatorVersion: '1.6.0' });
    expect(detailed.world.voxelSize).toBe(0.5);
    expect(physicalDimensions(detailed)).toEqual({ x: 128, y: 32, z: 128 });
    expectUnchangedGameplay(detailed, base);
    const additions = assertDetailedStructureIntegrity(detailed, base);
    expect(additions).toHaveLength(112);
    expect(countRemovedStructureCells(detailed, base)).toBe(24);
    expect(() => new StructureSupport(detailed.world, detailed.structures)).not.toThrow();

    expect(golden.provenance).toEqual({
      baselineRelease: 'v0.17.0',
      generatorId: 'desert-sortie-generator',
      generatorVersions: ['1.6.0', '1.7.0'],
      traversal: 'voxel-material-z-y-x',
      numericNormalizationDigits: 9,
      hash: 'fnv1a-uint32',
    });
    expect(generatorSignature(detailed, 'ridge-outpost')).toEqual(golden.signatures.half);

    const target = additions[0]!;
    const voxelSize = detailed.world.voxelSize;
    const result = applyBlast(detailed.world, {
      center: {
        x: (target.x + 0.5) * voxelSize,
        y: (target.y + 0.5) * voxelSize,
        z: (target.z + 0.5) * voxelSize,
      },
      radius: 1,
      strength: 1,
    });
    expect(
      result.removedVoxels.some(({ coordinate }) => coordinateKey(coordinate) === coordinateKey(target)),
    ).toBe(true);
    expect(detailed.world.getVoxel(target.x, target.y, target.z)).toBe(0);
  }, 20_000);

  it.each([8, 42, 1])('keeps new structure details supported on another desert layout, seed %i', (seed) => {
    const base = generateSortie(seed, HALF_RESOLUTION_GENERATOR_VERSION);
    const detailed = generateSortie(seed, DETAIL_HALF_GENERATOR_VERSION);
    expectUnchangedGameplay(detailed, base);
    expect(assertDetailedStructureIntegrity(detailed, base)).not.toHaveLength(0);
    expect(() => new StructureSupport(detailed.world, detailed.structures)).not.toThrow();
  });

  it('scales the same authored detail to a deterministic quarter-unit comparison', () => {
    const base = generateSortie(8, QUARTER_RESOLUTION_GENERATOR_VERSION);
    const detailed = generateSortie(8, DETAIL_QUARTER_GENERATOR_VERSION);

    expect(detailed.mission.id).toBe('desert-sortie-v17-00000008');
    expect(detailed.mission.source).toMatchObject({ generatorVersion: '1.7.0' });
    expect(detailed.world.voxelSize).toBe(0.25);
    expect(physicalDimensions(detailed)).toEqual({ x: 128, y: 32, z: 128 });
    expectUnchangedGameplay(detailed, base);
    expect(assertDetailedStructureIntegrity(detailed, base)).toHaveLength(912);
    expect(countRemovedStructureCells(detailed, base)).toBe(192);
    expect(() => new StructureSupport(detailed.world, detailed.structures)).not.toThrow();

    expect(generatorSignature(detailed, 'crosswind')).toEqual(golden.signatures.quarter);
  }, 60_000);
});

function expectUnchangedGameplay(detailed: GeneratedSortie, base: GeneratedSortie): void {
  expect(missionWithoutIdentity(detailed.mission)).toEqual(missionWithoutIdentity(base.mission));
  if (detailed.mission.source.type !== 'seeded' || base.mission.source.type !== 'seeded') {
    throw new Error('Generated sorties must use seeded mission sources.');
  }
  expect({ ...detailed.mission.source, generatorVersion: base.mission.source.generatorVersion }).toEqual(
    base.mission.source,
  );
  expect(detailed.combat).toEqual(base.combat);
  expect(detailed.landmarks).toEqual(base.landmarks);
  expect(detailed.materials).toEqual(base.materials);
}

function missionWithoutIdentity(mission: MissionDefinition): unknown {
  const result: Partial<MissionDefinition> = { ...mission };
  delete result.id;
  delete result.source;
  return result;
}

function assertDetailedStructureIntegrity(
  detailed: GeneratedSortie,
  base: GeneratedSortie,
): VoxelCoordinate[] {
  const owned = new Set<string>();
  const additions: VoxelCoordinate[] = [];
  expect(detailed.structures.map(({ id }) => id)).toEqual(base.structures.map(({ id }) => id));

  for (const structure of detailed.structures) {
    const baseStructure = base.structures.find(({ id }) => id === structure.id);
    if (baseStructure === undefined) throw new Error(`Missing base structure ${structure.id}.`);
    const baseCells = new Set(baseStructure.cells.map(coordinateKey));
    const structureCells = new Set(structure.cells.map(coordinateKey));
    const added = structure.cells.filter((coordinate) => !baseCells.has(coordinateKey(coordinate)));
    additions.push(...added);
    assertAddedComponentsTouchBase(added, baseCells, structureCells);

    for (const coordinate of structure.cells) {
      const key = coordinateKey(coordinate);
      expect(owned.has(key), `overlapping detailed structure cell ${key}`).toBe(false);
      owned.add(key);
      expect(detailed.world.getVoxel(coordinate.x, coordinate.y, coordinate.z)).toBeGreaterThan(0);
    }
  }
  return additions;
}

function assertAddedComponentsTouchBase(
  additions: readonly VoxelCoordinate[],
  baseCells: ReadonlySet<string>,
  structureCells: ReadonlySet<string>,
): void {
  const pending = new Map(additions.map((coordinate) => [coordinateKey(coordinate), coordinate]));
  while (pending.size > 0) {
    const seed = pending.values().next().value;
    if (seed === undefined) break;
    const queue = [seed];
    pending.delete(coordinateKey(seed));
    let touchesBase = false;
    for (let index = 0; index < queue.length; index += 1) {
      const coordinate = queue[index]!;
      for (const neighbor of neighbors(coordinate)) {
        const key = coordinateKey(neighbor);
        if (baseCells.has(key) && structureCells.has(key)) touchesBase = true;
        const connected = pending.get(key);
        if (connected !== undefined) {
          pending.delete(key);
          queue.push(connected);
        }
      }
    }
    expect(touchesBase, `unsupported detail component at ${coordinateKey(seed)}`).toBe(true);
  }
}

function countRemovedStructureCells(detailed: GeneratedSortie, base: GeneratedSortie): number {
  const detailedCells = new Set(detailed.structures.flatMap(({ cells }) => cells.map(coordinateKey)));
  return base.structures
    .flatMap(({ cells }) => cells)
    .filter((coordinate) => !detailedCells.has(coordinateKey(coordinate))).length;
}

function neighbors({ x, y, z }: VoxelCoordinate): readonly VoxelCoordinate[] {
  return [
    { x: x - 1, y, z },
    { x: x + 1, y, z },
    { x, y: y - 1, z },
    { x, y: y + 1, z },
    { x, y, z: z - 1 },
    { x, y, z: z + 1 },
  ];
}

function physicalDimensions(sortie: GeneratedSortie): Readonly<VoxelCoordinate> {
  const { dimensions, voxelSize } = sortie.world;
  return {
    x: dimensions.x * voxelSize,
    y: dimensions.y * voxelSize,
    z: dimensions.z * voxelSize,
  };
}

function coordinateKey({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}
