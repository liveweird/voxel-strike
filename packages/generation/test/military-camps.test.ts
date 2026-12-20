import type { VoxelCoordinate } from '@voxel-strike/contracts';
import { StructureSupport, applyBlast, type StructureDefinition } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { rebuildMilitaryInstallations } from '../src/military-camps.js';
import {
  STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_FINE_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
} from '../src/index.js';

const INSTALLATION_IDS = [
  'service-shelter',
  'bunker-redoubt',
  'warehouse-hammer',
  'watchtower-kite',
  'checkpoint-wall',
] as const;

const LAYOUT_SEEDS = [8, 4, 5, 2] as const;
const CAMP_VERSIONS = [STRATEGIC_FINE_GENERATOR_VERSION, STRATEGIC_EXTRA_FINE_GENERATOR_VERSION] as const;
const CAMP_CORPUS: ReadonlyArray<readonly [(typeof CAMP_VERSIONS)[number], number]> = CAMP_VERSIONS.flatMap(
  (version) => LAYOUT_SEEDS.map((seed) => [version, seed] as const),
);

describe('purpose-built military installations', () => {
  it.each([
    [STRATEGIC_FINE_GENERATOR_VERSION, 0.5],
    [STRATEGIC_EXTRA_FINE_GENERATOR_VERSION, 0.25],
  ] as const)(
    'builds supported recognizable architecture at %s',
    (version, voxelSize) => {
      const original = generateSortie(67, version);
      const oldBounds = Object.fromEntries(
        original.structures
          .filter(({ id }) => INSTALLATION_IDS.includes(id as (typeof INSTALLATION_IDS)[number]))
          .map((structure) => [structure.id, boundsOf(structure)]),
      );
      const rebuilt = rebuildMilitaryInstallations(original);
      const scale = 1 / voxelSize;

      expect(rebuilt.world.voxelSize).toBe(voxelSize);
      expect(rebuilt.mission).toBe(original.mission);
      expect(rebuilt.combat).toBe(original.combat);
      expect(rebuilt.landmarks).toBe(original.landmarks);
      expect(rebuilt.materials).toBe(original.materials);
      expect(rebuilt.structures.map(({ id }) => id)).toEqual([
        ...INSTALLATION_IDS,
        'bunker-field-stores',
        'warehouse-loading-platform',
        'warehouse-cargo-stack',
      ]);
      expect(() => new StructureSupport(rebuilt.world, rebuilt.structures)).not.toThrow();
      assertOwnedSolidVoxels(rebuilt);
      assertEveryComponentHasGroundSupport(rebuilt);

      for (const structure of rebuilt.structures) {
        const sourceId = sourceInstallationId(structure.id);
        const old = oldBounds[sourceId];
        if (old === undefined) throw new Error(`Missing old bounds for ${sourceId}.`);
        const current = boundsOf(structure);
        expect(current.min.x).toBeGreaterThanOrEqual(old.min.x);
        expect(current.max.x).toBeLessThanOrEqual(old.max.x);
        expect(current.min.z).toBeGreaterThanOrEqual(old.min.z);
        expect(current.max.z).toBeLessThanOrEqual(old.max.z);
      }

      assertWarehouse(rebuilt, scale);
      assertBunker(rebuilt, scale);
      assertWatchtower(rebuilt, scale);
      assertCheckpoint(rebuilt, scale);
    },
    120_000,
  );

  it.each(CAMP_CORPUS)(
    'stays inside prepared plots with valid support for %s seed %i',
    (version, seed) => {
      const original = generateSortie(seed, version);
      const oldBounds = new Map(original.structures.map((structure) => [structure.id, boundsOf(structure)]));
      const rebuilt = rebuildMilitaryInstallations(original);

      expect(() => new StructureSupport(rebuilt.world, rebuilt.structures)).not.toThrow();
      assertOwnedSolidVoxels(rebuilt);
      assertEveryComponentHasGroundSupport(rebuilt);
      for (const id of INSTALLATION_IDS) {
        const old = oldBounds.get(id)!;
        const current = boundsOf(structure(rebuilt, id));
        expect(current.min.x).toBeGreaterThanOrEqual(old.min.x);
        expect(current.max.x).toBeLessThanOrEqual(old.max.x);
        expect(current.min.z).toBeGreaterThanOrEqual(old.min.z);
        expect(current.max.z).toBeLessThanOrEqual(old.max.z);
      }
    },
    120_000,
  );

  it.each(['warehouse-hammer', 'warehouse-cargo-stack'])(
    'keeps %s destruction authoritative',
    (id) => {
      const rebuilt = rebuildMilitaryInstallations(generateSortie(67, STRATEGIC_FINE_GENERATOR_VERSION));
      const owned = structure(rebuilt, id);
      const topY = Math.max(...owned.cells.map(({ y }) => y));
      const target = owned.cells.find(({ y }) => y === topY);
      if (target === undefined) throw new Error(`Missing target for ${id}.`);
      const voxelSize = rebuilt.world.voxelSize;
      const support = new StructureSupport(rebuilt.world, rebuilt.structures);
      const blast = applyBlast(rebuilt.world, {
        center: {
          x: (target.x + 0.5) * voxelSize,
          y: (target.y + 0.5) * voxelSize,
          z: (target.z + 0.5) * voxelSize,
        },
        radius: 1.25,
        strength: 1,
      });
      expect(blast.removedVoxels.some(({ coordinate }) => key(coordinate) === key(target))).toBe(true);
      const collapse = support.collapseAffected(blast.removedVoxels);
      expect(collapse.pendingStructureIds).toEqual([]);
      expect(rebuilt.world.getVoxel(target.x, target.y, target.z)).toBe(0);
    },
    120_000,
  );
});

function assertWarehouse(sortie: GeneratedSortie, scale: number): void {
  const warehouse = structure(sortie, 'warehouse-hammer');
  const bounds = boundsOf(warehouse);
  const roofByZ = new Map<number, number>();
  for (const cell of warehouse.cells) roofByZ.set(cell.z, Math.max(roofByZ.get(cell.z) ?? 0, cell.y));
  expect(new Set(roofByZ.values()).size).toBeGreaterThanOrEqual(3);

  const doorWidth = Math.round(3 * scale);
  const doorStart = Math.floor((bounds.min.x + bounds.max.x - doorWidth + 1) / 2);
  const owned = new Set(warehouse.cells.map(key));
  for (let x = doorStart; x < doorStart + doorWidth; x += 1) {
    expect(owned.has(key({ x, y: bounds.min.y, z: bounds.min.z }))).toBe(false);
  }
  expect(structure(sortie, 'warehouse-loading-platform').cells.length).toBeGreaterThan(0);
  expect(structure(sortie, 'warehouse-cargo-stack').cells.length).toBeGreaterThan(0);
}

function assertBunker(sortie: GeneratedSortie, scale: number): void {
  const bunker = structure(sortie, 'bunker-redoubt');
  const bounds = boundsOf(bunker);
  const lower = bunker.cells.filter(({ y }) => y === bounds.min.y);
  const upper = bunker.cells.filter(({ y }) => y === bounds.min.y + Math.round(1.5 * scale));
  expect(horizontalExtent(upper).x).toBeLessThan(horizontalExtent(lower).x);
  expect(horizontalExtent(upper).z).toBeLessThan(horizontalExtent(lower).z);
  expect(structure(sortie, 'bunker-field-stores').cells.length).toBeGreaterThan(0);
}

function assertWatchtower(sortie: GeneratedSortie, scale: number): void {
  const tower = structure(sortie, 'watchtower-kite');
  const bounds = boundsOf(tower);
  const legs = tower.cells.filter(({ y }) => y === bounds.min.y);
  expect(connectedComponents(legs).length).toBe(4);
  expect(bounds.max.y - bounds.min.y + 1).toBeGreaterThanOrEqual(Math.round(7 * scale));
}

function assertCheckpoint(sortie: GeneratedSortie, scale: number): void {
  const wall = structure(sortie, 'checkpoint-wall');
  const bounds = boundsOf(wall);
  const alongX = bounds.max.x - bounds.min.x >= bounds.max.z - bounds.min.z;
  const base = wall.cells.filter(({ y }) => y === bounds.min.y);
  const occupied = new Set(base.map((cell) => (alongX ? cell.x : cell.z)));
  const axisMin = alongX ? bounds.min.x : bounds.min.z;
  const axisMax = alongX ? bounds.max.x : bounds.max.z;
  let longestGap = 0;
  let currentGap = 0;
  for (let axis = axisMin; axis <= axisMax; axis += 1) {
    currentGap = occupied.has(axis) ? 0 : currentGap + 1;
    longestGap = Math.max(longestGap, currentGap);
  }
  expect(longestGap).toBeGreaterThanOrEqual(Math.round(3.5 * scale));
}

function assertOwnedSolidVoxels(sortie: GeneratedSortie): void {
  const owner = new Map<string, string>();
  for (const definition of sortie.structures) {
    const limit = sortie.world.voxelSize === 0.25 ? 65_536 : 16_384;
    expect(definition.cells.length).toBeLessThanOrEqual(limit);
    for (const coordinate of definition.cells) {
      const coordinateKey = key(coordinate);
      expect(owner.get(coordinateKey), `overlap at ${coordinateKey}`).toBeUndefined();
      owner.set(coordinateKey, definition.id);
      const material = sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z);
      expect(sortie.world.isSolidMaterial(material), `${definition.id} empty at ${coordinateKey}`).toBe(true);
    }
  }
}

function assertEveryComponentHasGroundSupport(sortie: GeneratedSortie): void {
  const allOwned = new Set(sortie.structures.flatMap(({ cells }) => cells.map(key)));
  for (const definition of sortie.structures) {
    for (const component of connectedComponents(definition.cells)) {
      expect(
        component.some(({ x, y, z }) =>
          y === 0
            ? true
            : sortie.world.isSolidMaterial(sortie.world.getVoxel(x, y - 1, z)) &&
              !allOwned.has(key({ x, y: y - 1, z })),
        ),
        `${definition.id} has an unsupported component at ${key(component[0]!)}`,
      ).toBe(true);
    }
  }
}

function connectedComponents(cells: readonly Readonly<VoxelCoordinate>[]): VoxelCoordinate[][] {
  const pending = new Map(cells.map((cell) => [key(cell), { ...cell }]));
  const result: VoxelCoordinate[][] = [];
  while (pending.size > 0) {
    const seed = pending.values().next().value;
    if (seed === undefined) break;
    pending.delete(key(seed));
    const component = [seed];
    for (let index = 0; index < component.length; index += 1) {
      for (const neighbor of neighbors(component[index]!)) {
        const found = pending.get(key(neighbor));
        if (found !== undefined) {
          pending.delete(key(found));
          component.push(found);
        }
      }
    }
    result.push(component);
  }
  return result;
}

function neighbors({ x, y, z }: Readonly<VoxelCoordinate>): VoxelCoordinate[] {
  return [
    { x: x - 1, y, z },
    { x: x + 1, y, z },
    { x, y: y - 1, z },
    { x, y: y + 1, z },
    { x, y, z: z - 1 },
    { x, y, z: z + 1 },
  ];
}

function horizontalExtent(cells: readonly Readonly<VoxelCoordinate>[]): { x: number; z: number } {
  return {
    x: Math.max(...cells.map(({ x }) => x)) - Math.min(...cells.map(({ x }) => x)) + 1,
    z: Math.max(...cells.map(({ z }) => z)) - Math.min(...cells.map(({ z }) => z)) + 1,
  };
}

function sourceInstallationId(id: string): (typeof INSTALLATION_IDS)[number] {
  if (id.startsWith('warehouse-')) return 'warehouse-hammer';
  if (id.startsWith('bunker-')) return 'bunker-redoubt';
  if (INSTALLATION_IDS.includes(id as (typeof INSTALLATION_IDS)[number])) {
    return id as (typeof INSTALLATION_IDS)[number];
  }
  throw new Error(`Unexpected structure ${id}.`);
}

function structure(sortie: GeneratedSortie, id: string): StructureDefinition {
  const found = sortie.structures.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`Missing structure ${id}.`);
  return found;
}

function boundsOf(definition: StructureDefinition): { min: VoxelCoordinate; max: VoxelCoordinate } {
  const first = definition.cells[0];
  if (first === undefined) throw new Error(`Empty structure ${definition.id}.`);
  const min = { ...first };
  const max = { ...first };
  for (const cell of definition.cells.slice(1)) {
    min.x = Math.min(min.x, cell.x);
    min.y = Math.min(min.y, cell.y);
    min.z = Math.min(min.z, cell.z);
    max.x = Math.max(max.x, cell.x);
    max.y = Math.max(max.y, cell.y);
    max.z = Math.max(max.z, cell.z);
  }
  return { min, max };
}

function key({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}
