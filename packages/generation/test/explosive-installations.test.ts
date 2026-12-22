import { describe, expect, it } from 'vitest';
import { CONTRACT_FORMAT_VERSION, type VoxelCoordinate } from '@voxel-strike/contracts';
import { StructureSupport, VoxelWorld, applyBlast } from '@voxel-strike/voxels';

import {
  EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION,
  EXPLOSIVE_INSTALLATION_MATERIALS,
  BASE_DESERT_FINE_GENERATOR_VERSION,
  addExplosiveInstallations,
  generateSortie,
  isExpandedGenerator,
  isForestGenerator,
  isSortieGeneratorVersion,
  planExplosiveInstallationProp,
  type GeneratedSortie,
} from '../src/index.js';

const FORBIDDEN_SURFACES = new Set([20, 21, 24]);

describe('explosive installation prop planning', () => {
  it.each([0.5, 0.25] as const)('builds bounded rooted connected geometry at %f voxels', (voxelSize) => {
    for (const kind of ['fuel-tank', 'ammunition-store'] as const) {
      const plan = planExplosiveInstallationProp({
        id: `test-${kind}`,
        kind,
        origin: { x: 4, y: 1, z: 5 },
        voxelSize,
      });
      expect(plan.definition.cells.length).toBeGreaterThan(0);
      expect(plan.definition.cells.length).toBeLessThanOrEqual(4_096);
      expect(new Set(plan.definition.cells.map(key)).size).toBe(plan.definition.cells.length);
      expect(isFaceConnected(plan.definition.cells)).toBe(true);
      expect(Math.min(...plan.definition.cells.map(({ y }) => y))).toBe(1 / voxelSize);
      expect(plan.explosive.id).toBe(plan.definition.id);
      expect(plan.explosive.kind).toBe(kind);
    }
  });

  it('lets a direct blast remove authoritative fuel-tank cells', () => {
    const voxelSize = 0.5;
    const world = new VoxelWorld({
      dimensions: { x: 24, y: 16, z: 24 },
      chunkSize: 16,
      voxelSize,
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-ground',
          solid: true,
          blastResistance: 1,
          color: { r: 0.4, g: 0.3, b: 0.2, a: 1 },
        },
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 4,
          key: 'painted-metal',
          solid: true,
          blastResistance: 0.74,
          color: { r: 0.2, g: 0.3, b: 0.2, a: 1 },
        },
        ...EXPLOSIVE_INSTALLATION_MATERIALS,
      ],
    });
    const plan = planExplosiveInstallationProp({
      id: 'test-fuel-tank',
      kind: 'fuel-tank',
      origin: { x: 4, y: 1, z: 4 },
      voxelSize,
    });
    world.applyEdits([
      ...Array.from({ length: 8 * 8 }, (_, index) => ({
        coordinate: { x: index % 8, y: 1, z: Math.floor(index / 8) },
        materialId: 1,
      })),
      ...plan.edits,
    ]);
    const support = new StructureSupport(world, [plan.definition]);
    const result = applyBlast(world, { center: plan.explosive.position, radius: 2, strength: 1 });
    expect(
      result.removedVoxels.some(({ coordinate }) =>
        plan.definition.cells.some((cell) => key(cell) === key(coordinate)),
      ),
    ).toBe(true);
    expect(support.getRemainingVoxelCount(plan.definition.id)).toBeLessThan(plan.definition.cells.length);
  });
});

describe('versioned explosive installation generation', () => {
  it('registers the new versions in their expanded biome families', () => {
    for (const version of [
      EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
      EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
      EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION,
      EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    ] as const)
      expect(isExpandedGenerator(version) && isSortieGeneratorVersion(version)).toBe(true);
    expect(isForestGenerator(EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isForestGenerator(EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it.each([
    [EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION, 42],
    [EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION, 8],
    [EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION, 23],
    [EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION, 8],
  ] as const)(
    'places four dry paired props for %s seed %i',
    (version, seed) => {
      const sortie = generateSortie(seed, version);
      assertExplosiveInstallations(sortie);
      expect(sortie.mission.source.type).toBe('seeded');
      if (sortie.mission.source.type === 'seeded') {
        expect(sortie.mission.source.generatorVersion).toBe(version);
      }
      expect(sortie.mission.biome).toBe(
        version.startsWith('1.38') || version.startsWith('1.39') ? 'forest' : 'desert',
      );
      expect(sortie.materials.slice(-3).map(({ id }) => id)).toEqual([25, 26, 27]);
    },
    120_000,
  );

  it('retains bounded paired placement in both compact fallback layouts', () => {
    const source = generateSortie(42, BASE_DESERT_FINE_GENERATOR_VERSION);
    const materials = [...source.materials, ...EXPLOSIVE_INSTALLATION_MATERIALS];
    const world = new VoxelWorld({
      dimensions: { x: 256, y: 64, z: 128 },
      chunkSize: 32,
      voxelSize: 0.5,
      materials,
    });
    const sites = [
      {
        id: 'installation-airfield',
        kind: 'airfield' as const,
        bounds: { minX: 4, maxX: 60, minZ: 4, maxZ: 40 },
        position: { x: 32, y: 2, z: 22 },
        structureIds: [],
        accessRoad: [],
        targetId: 'turret-north',
      },
      {
        id: 'installation-base',
        kind: 'base' as const,
        bounds: { minX: 72, maxX: 108, minZ: 4, maxZ: 36 },
        position: { x: 90, y: 2, z: 20 },
        structureIds: [],
        accessRoad: [],
        targetId: 'turret-south',
      },
    ];
    world.applyEdits(
      sites.flatMap(({ bounds }) =>
        Array.from(
          { length: (bounds.maxX - bounds.minX) * 2 * (bounds.maxZ - bounds.minZ) * 2 * 4 },
          (_, index) => {
            const width = (bounds.maxX - bounds.minX) * 2;
            const depth = (bounds.maxZ - bounds.minZ) * 2;
            const y = index % 4;
            const plane = Math.floor(index / 4);
            return {
              coordinate: {
                x: bounds.minX * 2 + (plane % width),
                y,
                z: bounds.minZ * 2 + (Math.floor(plane / width) % depth),
              },
              materialId: 3,
            };
          },
        ),
      ),
    );
    const compact = addExplosiveInstallations({
      ...source,
      world,
      materials,
      structures: [],
      landmarks: [],
      waterBodies: [],
      installations: sites,
      combat: { ...source.combat, threats: [], supplies: [] },
    });
    expect(compact.combat.explosives).toHaveLength(4);
    for (const site of compact.installations ?? []) {
      const pair = compact.combat.explosives?.filter(({ id }) => site.structureIds.includes(id)) ?? [];
      expect(pair).toHaveLength(2);
      expect(distance(pair[0]!.position, pair[1]!.position)).toBeGreaterThanOrEqual(4);
      expect(distance(pair[0]!.position, pair[1]!.position)).toBeLessThanOrEqual(5);
    }
  }, 120_000);

  it('repeats explosive metadata and authoritative geometry for a seed', () => {
    const a = generateSortie(42, EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION);
    const b = generateSortie(42, EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION);
    expect(a.combat.explosives).toEqual(b.combat.explosives);
    expect(a.installations).toEqual(b.installations);
    expect(a.world.getStats()).toEqual(b.world.getStats());
    for (const explosive of a.combat.explosives ?? []) {
      expect(a.structures.find(({ id }) => id === explosive.id)).toEqual(
        b.structures.find(({ id }) => id === explosive.id),
      );
    }
  }, 120_000);
});

function assertExplosiveInstallations(sortie: GeneratedSortie): void {
  expect(sortie.combat.explosives).toHaveLength(4);
  expect(sortie.combat.explosives?.map(({ kind }) => kind)).toEqual([
    'fuel-tank',
    'fuel-tank',
    'fuel-tank',
    'ammunition-store',
  ]);
  const scale = 1 / sortie.world.voxelSize;
  const ownerByCell = new Map<string, string>();
  for (const structure of sortie.structures) {
    for (const cell of structure.cells) {
      expect(
        ownerByCell.has(key(cell)),
        `${key(cell)} owned by ${ownerByCell.get(key(cell))} and ${structure.id}`,
      ).toBe(false);
      ownerByCell.set(key(cell), structure.id);
    }
  }
  for (const site of sortie.installations ?? []) {
    const siteExplosives = sortie.combat.explosives?.filter(({ id }) => site.structureIds.includes(id)) ?? [];
    expect(siteExplosives).toHaveLength(2);
    expect(distance(siteExplosives[0]!.position, siteExplosives[1]!.position)).toBeGreaterThanOrEqual(4);
    expect(distance(siteExplosives[0]!.position, siteExplosives[1]!.position)).toBeLessThanOrEqual(5);
    for (const explosive of siteExplosives) {
      const structure = sortie.structures.find(({ id }) => id === explosive.id)!;
      expect(structure.cells.length).toBeLessThanOrEqual(4_096);
      expect(isFaceConnected(structure.cells)).toBe(true);
      expect(Math.min(...structure.cells.map(({ y }) => y))).toBe(site.position.y * scale);
      for (const cell of structure.cells) {
        expect(cell.x * sortie.world.voxelSize).toBeGreaterThanOrEqual(site.bounds.minX);
        expect((cell.x + 1) * sortie.world.voxelSize).toBeLessThanOrEqual(site.bounds.maxX);
        expect(cell.z * sortie.world.voxelSize).toBeGreaterThanOrEqual(site.bounds.minZ);
        expect((cell.z + 1) * sortie.world.voxelSize).toBeLessThanOrEqual(site.bounds.maxZ);
        expect(sortie.world.getVoxel(cell.x, cell.y, cell.z)).not.toBe(0);
      }
      const rootCells = structure.cells.filter(({ y }) => y === site.position.y * scale);
      expect(rootCells.length).toBeGreaterThan(0);
      for (const { x, z } of rootCells) {
        expect(sortie.world.getColumnSurfaceHeight(x, z)).toBeGreaterThan(site.position.y * scale);
        expect(FORBIDDEN_SURFACES.has(sortie.world.getVoxel(x, site.position.y * scale - 1, z))).toBe(false);
      }
      for (const landmark of sortie.landmarks) {
        const radius =
          sortie.combat.threats?.find(({ id }) => id === landmark.id)?.groundFootprintRadius ??
          landmark.radius;
        expect(distance(explosive.position, landmark.position)).toBeGreaterThan(radius + 1.5);
      }
    }
  }
  expect(
    () =>
      new StructureSupport(
        sortie.world,
        sortie.structures,
        sortie.world.voxelSize === 0.25
          ? { maxCellsPerStructure: 65_536, maxCellsPerEvaluation: 262_144 }
          : undefined,
      ),
  ).not.toThrow();
}

function isFaceConnected(cells: readonly Readonly<VoxelCoordinate>[]): boolean {
  const remaining = new Set(cells.map(key));
  const first = cells[0];
  if (!first) return false;
  const pending = [first];
  remaining.delete(key(first));
  while (pending.length > 0) {
    const cell = pending.pop()!;
    for (const neighbor of [
      { x: cell.x - 1, y: cell.y, z: cell.z },
      { x: cell.x + 1, y: cell.y, z: cell.z },
      { x: cell.x, y: cell.y - 1, z: cell.z },
      { x: cell.x, y: cell.y + 1, z: cell.z },
      { x: cell.x, y: cell.y, z: cell.z - 1 },
      { x: cell.x, y: cell.y, z: cell.z + 1 },
    ]) {
      if (!remaining.delete(key(neighbor))) continue;
      pending.push(neighbor);
    }
  }
  return remaining.size === 0;
}

function key({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}

function distance(
  left: Readonly<{ x: number; z: number }>,
  right: Readonly<{ x: number; z: number }>,
): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}
