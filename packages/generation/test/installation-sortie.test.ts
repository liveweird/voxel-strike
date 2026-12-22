import { describe, expect, it } from 'vitest';
import { StructureSupport } from '@voxel-strike/voxels';
import {
  BASE_DESERT_FINE_GENERATOR_VERSION,
  BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  WATER_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
} from '../src/index.js';

function assertSites(sortie: GeneratedSortie): void {
  const sites = sortie.installations!;
  expect(sites.map(({ kind }) => kind)).toEqual(['airfield', 'base']);
  const destroy = sortie.mission.objectives.find(({ type }) => type === 'destroy')!;
  if (destroy.type !== 'destroy') throw new Error('Expected destroy objective');
  expect(sites.map(({ targetId }) => targetId)).toEqual(destroy.targetIds);
  for (const site of sites) {
    const { bounds } = site;
    const target = sortie.combat.threats!.find(({ id }) => id === site.targetId)!;
    const landmark = sortie.landmarks.find(({ id }) => id === site.targetId)!;
    expect(target.position).toEqual(landmark.position);
    expect(target.position.x).toBeGreaterThan(bounds.minX);
    expect(target.position.x).toBeLessThan(bounds.maxX);
    expect(target.position.z).toBeGreaterThan(bounds.minZ);
    expect(target.position.z).toBeLessThan(bounds.maxZ);
    expect(target.position.y).toBe(site.position.y + target.radius);
    const scale = 1 / sortie.world.voxelSize;
    const radius = target.groundFootprintRadius ?? target.radius;
    const minX = Math.floor((target.position.x - radius) * scale),
      maxX = Math.ceil((target.position.x + radius) * scale);
    const minZ = Math.floor((target.position.z - radius) * scale),
      maxZ = Math.ceil((target.position.z + radius) * scale);
    for (let z = minZ; z < maxZ; z += 1)
      for (let x = minX; x < maxX; x += 1)
        expect(sortie.world.getColumnSurfaceHeight(x, z)).toBe(site.position.y * scale);

    expect(site.structureIds.length).toBeGreaterThanOrEqual(8);
    expect(site.accessRoad.length).toBeGreaterThan(1);
    for (const [index, point] of site.accessRoad.entries()) {
      if (index === 0) continue;
      const previous = site.accessRoad[index - 1]!;
      expect(Math.abs(point.x - previous.x) + Math.abs(point.z - previous.z)).toBe(1);
      const a = sortie.world.getColumnSurfaceHeight(
        Math.floor(previous.x * scale),
        Math.floor(previous.z * scale),
      )!;
      const b = sortie.world.getColumnSurfaceHeight(
        Math.floor(point.x * scale),
        Math.floor(point.z * scale),
      )!;
      expect(
        Math.abs(a - b) / scale,
        `${site.kind} road ${previous.x},${previous.z} -> ${point.x},${point.z}`,
      ).toBeLessThanOrEqual(1);
      expect(sortie.world.getVoxel(Math.floor(point.x * scale), b - 1, Math.floor(point.z * scale))).toBe(20);
    }
    for (const body of sortie.waterBodies!)
      for (const span of body.spans) {
        expect(
          span.z + 1 <= bounds.minZ ||
            span.z >= bounds.maxZ ||
            span.maxX <= bounds.minX ||
            span.minX >= bounds.maxX,
        ).toBe(true);
        expect(
          site.accessRoad.some(
            ({ x, z }) => z >= span.z && z < span.z + 1 && x >= span.minX && x < span.maxX,
          ),
        ).toBe(false);
      }
    for (const id of site.structureIds) {
      const structure = sortie.structures.find((s) => s.id === id)!;
      expect(structure.cells.length).toBeGreaterThan(0);
      const scale = 1 / sortie.world.voxelSize;
      expect(
        structure.cells.every(
          (cell) =>
            cell.x / scale >= bounds.minX &&
            cell.x / scale < bounds.maxX &&
            cell.z / scale >= bounds.minZ &&
            cell.z / scale < bounds.maxZ &&
            sortie.world.getVoxel(cell.x, cell.y, cell.z) !== 0,
        ),
      ).toBe(true);
    }
    for (const structure of sortie.structures.filter(
      ({ id }) => id.startsWith('forest-') || id.startsWith('desert-'),
    )) {
      expect(
        structure.cells.some(
          ({ x, z }) =>
            x * sortie.world.voxelSize >= bounds.minX &&
            x * sortie.world.voxelSize < bounds.maxX &&
            z * sortie.world.voxelSize >= bounds.minZ &&
            z * sortie.world.voxelSize < bounds.maxZ,
        ),
      ).toBe(false);
    }
  }
  const scale = 1 / sortie.world.voxelSize;
  const airfield = sites[0]!;
  let asphalt = 0,
    markings = 0;
  for (let z = airfield.bounds.minZ * scale; z < airfield.bounds.maxZ * scale; z += 1)
    for (let x = airfield.bounds.minX * scale; x < airfield.bounds.maxX * scale; x += 1) {
      const y = airfield.position.y * scale - 1;
      const material = sortie.world.getVoxel(x, y, z);
      if (material === 20) asphalt += 1;
      if (material === 21) markings += 1;
    }
  expect(asphalt / scale ** 2).toBeGreaterThan(400);
  expect(markings / scale ** 2).toBeGreaterThan(35);
  expect(
    () =>
      new StructureSupport(
        sortie.world,
        sortie.structures,
        sortie.world.voxelSize === 0.25
          ? { maxCellsPerStructure: 65536, maxCellsPerEvaluation: 262144 }
          : undefined,
      ),
  ).not.toThrow();
}

describe('versioned military installations', () => {
  it.each([
    0, 1, 2, 3, 4, 5, 8, 11, 23, 42, 43, 67, 99, 0x7fff_ffff, 0x8000_0000, 0xffff_ffff, 195948557, 2654435769,
    305419896, 3887287338,
  ])(
    'places both road-connected sites on desert seed %i',
    (seed) => {
      const sortie = generateSortie(seed, BASE_DESERT_FINE_GENERATOR_VERSION);
      assertSites(sortie);
    },
    120_000,
  );
  it('preserves module ownership and dry markings on extra-fine woodland', () => {
    assertSites(generateSortie(8, BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION));
  }, 120_000);
  it('preserves the published flat patrol support when connecting sites', () => {
    const seed = 42;
    const prior = generateSortie(seed, WATER_DESERT_FINE_GENERATOR_VERSION);
    const current = generateSortie(seed, BASE_DESERT_FINE_GENERATOR_VERSION);
    const patrol = prior.combat.threats!.find(({ patrol }) => patrol?.kind === 'scout-loop')!;
    const points = patrol.patrol!.waypoints;
    const radius = patrol.groundFootprintRadius ?? patrol.radius;
    for (const [index, start] of points.entries()) {
      const end = points[(index + 1) % points.length]!;
      const steps = Math.ceil(Math.hypot(end.x - start.x, end.z - start.z) * 2);
      for (let step = 0; step <= steps; step += 1) {
        const x = start.x + ((end.x - start.x) * step) / steps,
          z = start.z + ((end.z - start.z) * step) / steps;
        for (let dz = -radius; dz <= radius; dz += 0.5)
          for (let dx = -radius; dx <= radius; dx += 0.5) {
            const vx = Math.floor((x + dx) * 2),
              vz = Math.floor((z + dz) * 2);
            expect(current.world.getColumnSurfaceHeight(vx, vz)).toBe(
              prior.world.getColumnSurfaceHeight(vx, vz),
            );
          }
      }
    }
  }, 120_000);
  it('repeats the physical site layout for a seed', () => {
    const a = generateSortie(42, BASE_DESERT_FINE_GENERATOR_VERSION);
    const b = generateSortie(42, BASE_DESERT_FINE_GENERATOR_VERSION);
    expect(a.installations).toEqual(b.installations);
    expect(a.world.getStats()).toEqual(b.world.getStats());
  }, 120_000);
});
