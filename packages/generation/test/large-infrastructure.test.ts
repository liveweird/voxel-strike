import { describe, expect, it } from 'vitest';

import { addExpandedHydrology } from '../src/hydrology.js';
import { addMilitaryInstallations } from '../src/military-installations.js';
import {
  EXPANDED_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
} from '../src/index.js';

describe('large battlefield infrastructure', () => {
  it('routes water through every 512-unit row without changing its physical widths', () => {
    const sortie = addExpandedHydrology(largeFixture());
    const river = sortie.waterBodies?.find(({ kind }) => kind === 'river');
    const lake = sortie.waterBodies?.find(({ kind }) => kind === 'lake');

    expect(river?.spans).toHaveLength(512);
    expect(river?.spans[0]?.z).toBe(0);
    expect(river?.spans.at(-1)?.z).toBe(511);
    expect(new Set(river?.spans.map(({ minX, maxX }) => maxX - minX))).toEqual(new Set([9]));
    expect(lake?.spans).toHaveLength(21);
    expect(Math.max(...lake!.spans.map(({ maxX, minX }) => maxX - minX))).toBe(21);
    expect(sortie.structures.some(({ id }) => id.startsWith('water-bridge-'))).toBe(true);
  }, 30_000);

  it('places sites in separate large-map sectors with bounded road connectors', () => {
    const sortie = addMilitaryInstallations(addExpandedHydrology(largeFixture()));
    const [airfield, base] = sortie.installations ?? [];

    expect(airfield?.kind).toBe('airfield');
    expect(base?.kind).toBe('base');
    expect((airfield!.position.z - 256) * (base!.position.z - 256)).toBeLessThan(0);
    expect(airfield!.accessRoad.length).toBeGreaterThan(1);
    expect(base!.accessRoad.length).toBeGreaterThan(1);
    expect(airfield!.accessRoad.length).toBeLessThanOrEqual(97);
    expect(base!.accessRoad.length).toBeLessThanOrEqual(97);
  }, 30_000);
});

function largeFixture(): GeneratedSortie {
  const source = generateSortie(8, EXPANDED_DESERT_FINE_GENERATOR_VERSION);
  const world = {
    dimensions: { x: 1_024, y: 64, z: 1_024 },
    chunkSize: 32,
    voxelSize: 0.5,
    getColumnSurfaceHeight: () => 12,
    getVoxel: () => 0,
    applyEdits: () => ({ applied: 0, dirtyChunks: [] }),
  } as unknown as GeneratedSortie['world'];
  return {
    ...source,
    mission: {
      ...source.mission,
      worldSize: { x: 512, y: source.mission.worldSize.y, z: 512 },
    },
    world,
    landmarks: source.landmarks.map((landmark) => ({
      ...landmark,
      position: {
        ...landmark.position,
        x: landmark.position.x * 2,
        z: landmark.position.z * 2,
      },
    })),
    combat: {
      ...source.combat,
      threats: source.combat.threats?.map((threat) => ({
        ...threat,
        position: { ...threat.position, x: threat.position.x * 2, z: threat.position.z * 2 },
        patrol: threat.patrol && {
          ...threat.patrol,
          waypoints: threat.patrol.waypoints.map((point) => ({
            ...point,
            x: point.x * 2,
            z: point.z * 2,
          })),
        },
      })),
    },
    structures: source.structures.filter(({ id }) => !id.startsWith('desert-') && !id.startsWith('forest-')),
  };
}
