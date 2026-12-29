import { validateContract } from '@voxel-strike/contracts';
import { StructureSupport } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedGenerator,
  isForestGenerator,
  type GeneratedSortie,
} from '../src/index.js';

const EXPANDED_VERSIONS = [
  EXPANDED_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
] as const;

describe('expanded 256-unit sortie generation', () => {
  it('publishes four explicit size, biome and density identities', () => {
    expect(EXPANDED_VERSIONS).toEqual(['1.24.0', '1.25.0', '1.26.0', '1.27.0']);
    for (const version of EXPANDED_VERSIONS) expect(isExpandedGenerator(version)).toBe(true);
    expect(isForestGenerator(EXPANDED_FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it('builds a deterministic connected Fine desert battlefield with rooted fence panels', () => {
    const first = generateSortie(8, EXPANDED_DESERT_FINE_GENERATOR_VERSION);
    const second = generateSortie(8, EXPANDED_DESERT_FINE_GENERATOR_VERSION);

    assertExpandedWorld(first, 0.5, 'desert');
    expect(first.mission).toEqual(second.mission);
    expect(first.combat).toEqual(second.combat);
    expect(first.structures).toEqual(second.structures);
    expect(first.world.getStats()).toEqual(second.world.getStats());
    expect(() => new StructureSupport(first.world, first.structures)).not.toThrow();

    const fences = first.structures.filter(({ id }) => id.startsWith('perimeter-fence-'));
    expect(fences.length).toBeGreaterThanOrEqual(16);
    expect(new Set(fences.map(({ id }) => id)).size).toBe(fences.length);
    for (const fence of fences) {
      expect(fence.cells.some(({ x, y, z }) => y > 0 && first.world.getVoxel(x, y - 1, z) !== 0)).toBe(true);
    }
    assertWarehousePerimeter(first);
    assertRoadSurface(first, 'checkpoint-wall', 'bunker-redoubt');
  }, 60_000);

  it('scales the same physical battlefield to Extra fine forest voxels', () => {
    const sortie = generateSortie(8, EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION);
    assertExpandedWorld(sortie, 0.25, 'forest');
    expect(() => new StructureSupport(sortie.world, sortie.structures)).not.toThrow();
    assertRoadSurface(sortie, 'checkpoint-wall', 'bunker-redoubt');
  }, 90_000);

  it.each([11, 5, 43])(
    'keeps roads and the cardinal warehouse gate open for layout seed %i',
    (seed) => {
      const sortie = generateSortie(seed, EXPANDED_DESERT_FINE_GENERATOR_VERSION);
      assertRoadSurface(sortie, 'checkpoint-wall', 'bunker-redoubt');
      assertWarehouseGate(sortie);
      assertWarehousePerimeter(sortie);
      assertExtractionPad(sortie);
    },
    30_000,
  );
});

function assertExpandedWorld(sortie: GeneratedSortie, voxelSize: 0.5 | 0.25, biome: 'desert' | 'forest') {
  expect(validateContract('MissionDefinition', sortie.mission)).toBe(true);
  expect(sortie.mission.worldSize).toEqual({ x: 256, y: 32, z: 256 });
  expect(sortie.mission.biome).toBe(biome);
  expect(sortie.world.voxelSize).toBe(voxelSize);
  expect(sortie.world.dimensions).toEqual({
    x: 256 / voxelSize,
    y: 32 / voxelSize,
    z: 256 / voxelSize,
  });
}

function assertRoadSurface(sortie: GeneratedSortie, startId: string, endId: string): void {
  const { biome } = sortie.mission;
  if (biome === 'arctic') throw new Error('Expanded road test requires a desert or forest sortie.');
  const start = sortie.landmarks.find(({ id }) => id === startId)?.position;
  const end = sortie.landmarks.find(({ id }) => id === endId)?.position;
  if (!start || !end) throw new Error('Expanded road test lacks landmark endpoints.');
  const roadStart = { x: start.x - 0.5, z: start.z - 0.5 };
  const roadEnd = { x: end.x - 0.5, z: end.z - 0.5 };
  const midpoint = { x: (roadStart.x + roadEnd.x) / 2, z: (roadStart.z + roadEnd.z) / 2 };
  const scale = 1 / sortie.world.voxelSize;
  const dx = roadEnd.x - roadStart.x;
  const dz = roadEnd.z - roadStart.z;
  const length = Math.hypot(dx, dz);
  for (const crossOffset of [-2, 0, 2]) {
    const worldX = midpoint.x + (-dz / length) * crossOffset;
    const worldZ = midpoint.z + (dx / length) * crossOffset;
    const x = Math.floor(worldX * scale);
    const z = Math.floor(worldZ * scale);
    const top = sortie.world.getColumnSurfaceHeight(x, z);
    expect(top).toBeDefined();
    expect(sortie.world.getMaterial(sortie.world.getVoxel(x, top! - 1, z))?.key).toBe(
      biomeRoadMaterial(biome),
    );
  }
}

function biomeRoadMaterial(biome: 'desert' | 'forest'): string {
  return biome === 'forest' ? 'woodland-road-stone' : 'desert-rock';
}

function assertWarehouseGate(sortie: GeneratedSortie): void {
  const warehouse = sortie.landmarks.find(({ id }) => id === 'warehouse-hammer')?.position;
  const supply = sortie.landmarks.find(({ id }) => id === 'supply-deep')?.position;
  if (!warehouse || !supply) throw new Error('Expanded gate test lacks warehouse access landmarks.');
  const center = { x: warehouse.x - 0.5, z: warehouse.z - 0.5 };
  const from = { x: supply.x - 0.5, z: supply.z - 0.5 };
  const dx = from.x - center.x;
  const dz = from.z - center.z;
  const alongX = Math.abs(dx) >= Math.abs(dz);
  const direction = Math.sign((alongX ? dx : dz) || 1);
  const crossing = alongX
    ? { x: center.x + direction * 16, z: center.z }
    : { x: center.x, z: center.z + direction * 16 };
  const scale = 1 / sortie.world.voxelSize;
  const fenceCells = new Set(
    sortie.structures
      .filter(({ id }) => id.startsWith('perimeter-fence-'))
      .flatMap(({ cells }) => cells.map(({ x, y, z }) => `${x},${y},${z}`)),
  );
  for (const offset of [-2, -1, 0, 1, 2]) {
    const worldX = crossing.x + (alongX ? 0 : offset);
    const worldZ = crossing.z + (alongX ? offset : 0);
    const x = Math.floor(worldX * scale);
    const z = Math.floor(worldZ * scale);
    const top = sortie.world.getColumnSurfaceHeight(x, z)!;
    expect(sortie.world.getMaterial(sortie.world.getVoxel(x, top - 1, z))?.key).toBe('desert-rock');
    expect([...fenceCells].some((key) => key.startsWith(`${x},`) && key.endsWith(`,${z}`))).toBe(false);
  }
}

function assertWarehousePerimeter(sortie: GeneratedSortie): void {
  const warehouse = sortie.landmarks.find(({ id }) => id === 'warehouse-hammer')?.position;
  if (!warehouse) throw new Error('Expanded perimeter test lacks a warehouse landmark.');
  const center = { x: warehouse.x - 0.5, z: warehouse.z - 0.5 };
  const occupiedColumns = new Set(
    sortie.structures
      .filter(({ id }) => id.startsWith('perimeter-fence-'))
      .flatMap(({ cells }) =>
        cells.map(
          ({ x, z }) => `${Math.floor(x * sortie.world.voxelSize)},${Math.floor(z * sortie.world.voxelSize)}`,
        ),
      ),
  );
  for (let offset = -16; offset <= 16; offset += 1) {
    if (Math.abs(offset) <= 4) continue;
    expect(occupiedColumns.has(`${center.x + offset},${center.z - 16}`)).toBe(true);
    expect(occupiedColumns.has(`${center.x + offset},${center.z + 16}`)).toBe(true);
    expect(occupiedColumns.has(`${center.x - 16},${center.z + offset}`)).toBe(true);
    expect(occupiedColumns.has(`${center.x + 16},${center.z + offset}`)).toBe(true);
  }
}

function assertExtractionPad(sortie: GeneratedSortie): void {
  const extraction = sortie.landmarks.find(({ id }) => id === 'sortie-extraction')?.position;
  if (!extraction) throw new Error('Expanded pad test lacks extraction.');
  const center = { x: extraction.x - 0.5, z: extraction.z - 0.5 };
  const scale = 1 / sortie.world.voxelSize;
  const samples = [
    { x: center.x, z: center.z, material: 'weathered-concrete' },
    { x: center.x + 5, z: center.z, material: 'painted-metal' },
    { x: center.x - 5, z: center.z, material: 'painted-metal' },
    { x: center.x, z: center.z + 5, material: 'painted-metal' },
    { x: center.x, z: center.z - 5, material: 'painted-metal' },
  ];
  const heights = samples.map(({ x, z, material }) => {
    const voxelX = Math.floor(x * scale);
    const voxelZ = Math.floor(z * scale);
    const top = sortie.world.getColumnSurfaceHeight(voxelX, voxelZ)!;
    expect(sortie.world.getMaterial(sortie.world.getVoxel(voxelX, top - 1, voxelZ))?.key).toBe(material);
    return top * sortie.world.voxelSize;
  });
  expect(new Set(heights).size).toBe(1);
}
