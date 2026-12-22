import { CONTRACT_FORMAT_VERSION, type MaterialDefinition } from '@voxel-strike/contracts';
import { VoxelWorld, type VoxelEdit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { INSTALLATION_MATERIALS } from '../src/installation-modules.js';
import type { CapturedRoadNetwork } from '../src/road-convoys.js';
import { DESERT_DETAIL_FINE_GENERATOR_VERSION, generateSortie } from '../src/sortie.js';
import { addStrategicFieldBattery } from '../src/strategic-field-battery.js';
import type { GeneratedSortie } from '../src/types.js';

const SCALE = 2;
const ROADS: CapturedRoadNetwork = [
  [
    { x: 80, z: 128 },
    { x: 176, z: 128 },
  ],
];
const MATERIALS: readonly MaterialDefinition[] = [
  material(1, 'ground'),
  material(3, 'weathered-concrete'),
  material(4, 'painted-metal'),
  ...INSTALLATION_MATERIALS,
];
const ACTUAL_CASES = [
  { seed: 0, expectedPosition: [339.25, 7, 193.5], expectedOwned: 337 },
  { seed: 5, expectedPosition: [237.75, 3, 344.5], expectedOwned: 252 },
  { seed: 8, expectedPosition: [236.75, 3, 155], expectedOwned: 248 },
  { seed: 11, expectedPosition: [314.75, 3, 264], expectedOwned: 314 },
  { seed: 42, expectedPosition: [155.5, 5, 301.75], expectedOwned: 318 },
  { seed: 43, expectedPosition: [152, 3, 249.75], expectedOwned: 250 },
  { seed: 67, expectedPosition: [311.25, 3, 238.5], expectedOwned: 249 },
  { seed: 0xffff_ffff, expectedPosition: undefined, expectedOwned: 0 },
] as const;

describe('strategic field battery', () => {
  it.each(ACTUAL_CASES)(
    'pins actual battery availability for seed $seed',
    ({ seed, expectedPosition, expectedOwned }) => {
      const sortie = generateSortie(seed, '1.60.0');
      const site = sortie.installations?.find(({ id }) => id === 'large-missile-site');
      const structures = sortie.structures.filter(({ id }) => id.startsWith('large-missile-site-'));
      const actors = sortie.combat.threats?.filter(({ id }) => id.startsWith('large-missile-site-')) ?? [];
      const owned = structures.reduce((sum, structure) => sum + structure.cells.length, 0);
      if (!expectedPosition) {
        expect(site).toBeUndefined();
        expect(actors).toHaveLength(0);
        expect(structures).toHaveLength(0);
        expect(sortie.mission.objectives.some(({ id }) => id === 'neutralize-missile-site')).toBe(false);
        return;
      }
      expect(site?.position).toEqual(vector(expectedPosition));
      expect(actors).toHaveLength(2);
      expect(structures).toHaveLength(3);
      expect(owned).toBe(expectedOwned);
      expect(owned).toBeLessThanOrEqual(4_096);
      expect(
        structures.every((structure) =>
          structure.cells.every(({ x, y, z }) => sortie.world.getVoxel(x, y, z) !== 0),
        ),
      ).toBe(true);
    },
    120_000,
  );

  it('adds one deterministic roadside radar battery as an atomic objective', () => {
    const first = fixture();
    const repeated = fixture();

    const result = addStrategicFieldBattery(first, ROADS);
    const again = addStrategicFieldBattery(repeated, ROADS);

    expect(result).not.toBe(first);
    expect(result.structures).toEqual(again.structures);
    expect(result.installations?.at(-1)).toMatchObject({
      id: 'large-missile-site',
      kind: 'base',
      label: 'MISSILE SITE',
      targetId: 'large-missile-site-radar',
    });
    expect(result.combat.threats?.filter(({ id }) => id.startsWith('large-missile-site-'))).toEqual([
      expect.objectContaining({ id: 'large-missile-site-sam', armor: 75, hostileWeapon: 'sam' }),
      expect.objectContaining({ id: 'large-missile-site-launcher', armor: 80, attackProfile: 'passive' }),
    ]);
    expect(result.mission.objectives.at(-1)).toEqual({
      id: 'neutralize-missile-site',
      type: 'destroy',
      label: 'Neutralize missile site',
      targetIds: ['large-missile-site-sam', 'large-missile-site-launcher'],
      requiredCount: 2,
    });
    expect(result.equipment).toMatchObject({
      'large-missile-site-sam': 's-300ps',
      'large-missile-site-launcher': 'scud-b',
    });
    const additions = result.structures.filter(({ id }) => id.startsWith('large-missile-site-'));
    expect(additions).toHaveLength(3);
    expect(additions.reduce((sum, structure) => sum + structure.cells.length, 0)).toBeLessThanOrEqual(4_096);
    for (const structure of additions) {
      const bounds = physicalBounds(structure);
      expect(bounds.maxZ <= 124.5 || bounds.minZ >= 131.5).toBe(true);
    }
    for (const actor of result.combat.threats?.filter(({ id }) => id.startsWith('large-missile-site-')) ??
      []) {
      const footprint = actor.groundFootprintRadius!;
      expect(actor.position.z - footprint >= 131.5 || actor.position.z + footprint <= 124.5).toBe(true);
      const surface = (actor.position.y - actor.radius) * SCALE;
      for (
        let z = Math.floor((actor.position.z - footprint) * SCALE);
        z < Math.ceil((actor.position.z + footprint) * SCALE);
        z += 1
      )
        for (
          let x = Math.floor((actor.position.x - footprint) * SCALE);
          x < Math.ceil((actor.position.x + footprint) * SCALE);
          x += 1
        )
          expect(result.world.getColumnSurfaceHeight(x, z)).toBe(surface);
    }
  });

  it('omits the complete site atomically when water or a stable identity blocks placement', () => {
    const waterBlocked = fixture({
      waterBodies: [
        {
          id: 'full-lake',
          kind: 'lake',
          level: 4,
          spans: Array.from({ length: 512 }, (_, z) => ({ z, minX: 0, maxX: 512 })),
        },
      ],
    });
    const duplicateBase = fixture();
    const installationBlocked = fixture({
      installations: [
        {
          id: 'existing-world-installation',
          kind: 'base',
          bounds: { minX: 0, maxX: 512, minZ: 0, maxZ: 512 },
          position: { x: 256, y: 4, z: 256 },
          structureIds: [],
          accessRoad: [],
          targetId: 'existing-world-target',
        },
        {
          id: 'existing-secondary-installation',
          kind: 'airfield',
          bounds: { minX: 500, maxX: 512, minZ: 500, maxZ: 512 },
          position: { x: 506, y: 4, z: 506 },
          structureIds: [],
          accessRoad: [],
          targetId: 'existing-secondary-target',
        },
      ],
    });
    const duplicate = {
      ...duplicateBase,
      mission: {
        ...duplicateBase.mission,
        objectives: [
          ...duplicateBase.mission.objectives,
          {
            id: 'neutralize-missile-site',
            type: 'destroy' as const,
            targetIds: ['existing-target'] as [string],
            requiredCount: 1,
          },
        ] as GeneratedSortie['mission']['objectives'],
      },
    };

    for (const sortie of [waterBlocked, installationBlocked, duplicate]) {
      const before = sortie.world.getStats();
      expect(addStrategicFieldBattery(sortie, ROADS)).toBe(sortie);
      expect(sortie.world.getStats()).toEqual(before);
    }
  });
});

function fixture(
  overrides: Partial<Pick<GeneratedSortie, 'waterBodies' | 'installations'>> = {},
): GeneratedSortie {
  const source = generateSortie(42, DESERT_DETAIL_FINE_GENERATOR_VERSION);
  const world = new VoxelWorld({
    dimensions: { x: 1_024, y: 64, z: 1_024 },
    chunkSize: 16,
    voxelSize: 0.5,
    materials: MATERIALS,
  });
  const terrain: VoxelEdit[] = [];
  for (let z = 64 * SCALE; z < 192 * SCALE; z += 1)
    for (let x = 48 * SCALE; x < 208 * SCALE; x += 1)
      for (let y = 0; y < 8; y += 1) terrain.push({ coordinate: { x, y, z }, materialId: 1 });
  world.applyEdits(terrain);
  return {
    ...source,
    mission: {
      ...source.mission,
      source: { type: 'seeded', generatorId: 'desert-sortie-generator', generatorVersion: '1.59.0' },
      worldSize: { x: 512, y: 32, z: 512 },
      spawnPosition: { x: 32, y: 4, z: 32 },
      extractionPosition: { x: 480, y: 4, z: 480 },
    },
    world,
    structures: [],
    combat: {
      ...source.combat,
      threats: [],
      supplies: [],
      explosives: [],
      roadRoutes: [],
      airfieldResponse: undefined,
    },
    materials: MATERIALS,
    landmarks: [
      { id: 'spawn', kind: 'spawn', position: { x: 32, y: 4, z: 32 }, radius: 3 },
      { id: 'extraction', kind: 'extraction', position: { x: 480, y: 4, z: 480 }, radius: 3 },
    ],
    installations: overrides.installations ?? [installation('airfield', 340), installation('base', 420)],
    waterBodies: overrides.waterBodies ?? [],
  };
}

function physicalBounds(structure: Readonly<{ cells: readonly Readonly<{ x: number; z: number }>[] }>) {
  return {
    minX: Math.min(...structure.cells.map(({ x }) => x)) / SCALE,
    maxX: (Math.max(...structure.cells.map(({ x }) => x)) + 1) / SCALE,
    minZ: Math.min(...structure.cells.map(({ z }) => z)) / SCALE,
    maxZ: (Math.max(...structure.cells.map(({ z }) => z)) + 1) / SCALE,
  };
}

function vector([x, y, z]: readonly [number, number, number]) {
  return { x, y, z };
}

function installation(kind: 'airfield' | 'base', center: number) {
  return {
    id: `installation-${kind}`,
    kind,
    bounds: { minX: center - 20, maxX: center + 20, minZ: center - 20, maxZ: center + 20 },
    position: { x: center, y: 4, z: center },
    structureIds: [],
    accessRoad: [],
    targetId: `${kind}-target`,
  } as const;
}

function material(id: number, key: string): MaterialDefinition {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    id,
    key,
    color: { r: 0.5, g: 0.5, b: 0.5, a: 1 },
    blastResistance: 0.5,
    solid: true,
  };
}
