import { CONTRACT_FORMAT_VERSION, type MaterialDefinition } from '@voxel-strike/contracts';
import { VoxelWorld, type StructureDefinition, type VoxelEdit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { addLargeCheckpointInfrastructure } from '../src/large-checkpoint-infrastructure.js';
import { INSTALLATION_MATERIALS } from '../src/installation-modules.js';
import {
  CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  generateSortie,
} from '../src/sortie.js';
import type { CapturedRoadNetwork } from '../src/road-convoys.js';
import type { GeneratedInstallation, GeneratedSortie, WaterBody } from '../src/types.js';

const WORLD_SIZE = 96;
const VOXEL_SIZE = 0.5;
const SCALE = 1 / VOXEL_SIZE;
const ROAD_Z = 48;
const ROADS: CapturedRoadNetwork = [
  [
    { x: 16, z: ROAD_Z },
    { x: 80, z: ROAD_Z },
  ],
];
const MATERIALS: readonly MaterialDefinition[] = [
  material(1, 'ground'),
  material(3, 'weathered-concrete'),
  material(4, 'painted-metal'),
  ...INSTALLATION_MATERIALS,
];

describe('Large checkpoint infrastructure placement', () => {
  it('keeps bounded authored checkpoint coverage across reference and extra seeds', () => {
    const cases = [
      [0, 2, 1, 0],
      [4, 2, 1, 0],
      [5, 2, 0, 1],
      [8, 4, 2, 0],
      [11, 2, 1, 0],
      [42, 2, 1, 0],
      [43, 2, 0, 1],
      [67, 0, 0, 0],
      [0xffff_ffff, 2, 0, 1],
    ] as const;
    for (const [seed, expectedGarrisons, expectedFull, expectedOmissions] of cases) {
      const current = generateSortie(seed, CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION);
      const currentGarrisons = checkpointThreatIds(current);
      const additions = current.structures.filter(({ id }) => id.startsWith('large-checkpoint-'));
      const sectors = ['north', 'south'] as const;
      const full = sectors.filter(
        (sector) => additions.filter(({ id }) => id.startsWith(`large-checkpoint-${sector}-`)).length === 3,
      ).length;
      const barriers = sectors.filter(
        (sector) => additions.filter(({ id }) => id.startsWith(`large-checkpoint-${sector}-`)).length === 2,
      ).length;
      const completePairs = sectors.filter((sector) =>
        [`large-checkpoint-${sector}-truck`, `large-checkpoint-${sector}-manpad`].every((id) =>
          currentGarrisons.includes(id),
        ),
      ).length;
      const omission = completePairs - full - barriers;

      expect(currentGarrisons).toHaveLength(expectedGarrisons);
      expect(full).toBe(expectedFull);
      expect(barriers).toBe(0);
      expect(omission).toBe(expectedOmissions);
      expect(current.combat.cargoDrops).toHaveLength(1);
      expect(current.combat.airfieldResponse).toBeDefined();
      expect(full + barriers + omission).toBe(completePairs);
      expect(additions.length).toBeLessThanOrEqual(6);
      expect(additions.reduce((total, structure) => total + structure.cells.length, 0)).toBeLessThanOrEqual(
        2_048,
      );
    }
  }, 180_000);

  it('adds one deterministic rooted bundle without occupying the road or actor squares', () => {
    const first = fixture();
    const second = fixture();
    const initialCells = new Set<string>();
    for (let z = 0; z < first.world.dimensions.z; z += 1)
      for (let x = 0; x < first.world.dimensions.x; x += 1) {
        const top = first.world.getColumnSurfaceHeight(x, z);
        if (top !== undefined) for (let y = 0; y < top; y += 1) initialCells.add(key({ x, y, z }));
      }

    const result = addLargeCheckpointInfrastructure(first, ROADS);
    const repeated = addLargeCheckpointInfrastructure(second, ROADS);

    expect(result).not.toBe(first);
    expect(result.structures).toEqual(repeated.structures);
    expect(result.structures.map(({ id }) => id).sort()).toEqual([
      'large-checkpoint-north-barrier-1',
      'large-checkpoint-north-barrier-2',
      'large-checkpoint-north-guard-hut',
    ]);
    expect(
      result.structures.reduce((total, structure) => total + structure.cells.length, 0),
    ).toBeLessThanOrEqual(2_048);
    expect(result.combat).toBe(first.combat);
    expect(result.mission).toBe(first.mission);

    const actors = first.combat.threats ?? [];
    for (const structure of result.structures) {
      const bounds = physicalBounds(structure);
      expect(bounds.maxZ <= ROAD_Z - 3.5 || bounds.minZ >= ROAD_Z + 3.5).toBe(true);
      for (const actor of actors) {
        const radius = actor.groundFootprintRadius ?? actor.radius;
        expect(
          rectanglesOverlap(bounds, {
            minX: actor.position.x - radius,
            maxX: actor.position.x + radius,
            minZ: actor.position.z - radius,
            maxZ: actor.position.z + radius,
          }),
        ).toBe(false);
      }
      expect(structure.cells.every(({ x, y, z }) => result.world.getVoxel(x, y, z) !== 0)).toBe(true);
    }
    const footingCells = result.structures.flatMap(({ cells }) =>
      cells.filter((cell) => !initialCells.has(key(cell)) && cell.y < 9),
    );
    expect(footingCells.length).toBeGreaterThan(0);
    expect(footingCells.every(({ x, y, z }) => result.world.getVoxel(x, y, z) === 3)).toBe(true);
  });

  it('returns the original sortie when water or an installation reserves every candidate', () => {
    const waterBlocked = fixture({ waterBodies: fullWater() });
    const installationBlocked = fixture({ installations: [fullInstallation()] });

    expect(addLargeCheckpointInfrastructure(waterBlocked, ROADS)).toBe(waterBlocked);
    expect(addLargeCheckpointInfrastructure(installationBlocked, ROADS)).toBe(installationBlocked);
  });

  it('does not mutate the world for an incomplete checkpoint pair', () => {
    const sortie = fixture();
    const incomplete = {
      ...sortie,
      combat: {
        ...sortie.combat,
        threats: sortie.combat.threats?.filter(({ id }) => id !== 'large-checkpoint-north-manpad'),
      },
    };
    const before = sortie.world.getStats();

    expect(addLargeCheckpointInfrastructure(incomplete, ROADS)).toBe(incomplete);
    expect(sortie.world.getStats()).toEqual(before);
  });

  it('omits modules whose roof would exceed the authoritative world height', () => {
    const sortie = fixture();
    const highWorld = flatWorld(14, 16);
    const high = { ...sortie, world: highWorld };
    const before = highWorld.getStats();

    expect(addLargeCheckpointInfrastructure(high, ROADS)).toBe(high);
    expect(highWorld.getStats()).toEqual(before);
  });

  it('does not append a bundle when one of its stable structure IDs already exists', () => {
    const sortie = fixture();
    const duplicate = {
      ...sortie,
      structures: [reservation('large-checkpoint-north-barrier-1', 2, 3, 70, 71)],
    };

    expect(addLargeCheckpointInfrastructure(duplicate, ROADS)).toBe(duplicate);
  });

  it('falls back atomically to two barriers when both guard-hut shoulders are reserved', () => {
    const sortie = fixture();
    const guarded = {
      ...sortie,
      structures: [
        reservation('guard-hut-north-reservation', 10, 80, 39, 43),
        reservation('guard-hut-south-reservation', 10, 80, 53.5, 57.5),
      ],
    };

    const result = addLargeCheckpointInfrastructure(guarded, ROADS);
    const additions = result.structures.filter(({ id }) => id.startsWith('large-checkpoint-'));

    expect(additions.map(({ id }) => id).sort()).toEqual([
      'large-checkpoint-north-barrier-1',
      'large-checkpoint-north-barrier-2',
    ]);
    expect(additions.every(({ id }) => !id.endsWith('guard-hut'))).toBe(true);
  });
});

function fixture(
  overrides: Readonly<Pick<GeneratedSortie, 'waterBodies' | 'installations'>> = {},
): GeneratedSortie {
  const source = generateSortie(42, DESERT_DETAIL_FINE_GENERATOR_VERSION);
  const world = new VoxelWorld({
    dimensions: { x: WORLD_SIZE * SCALE, y: 64, z: WORLD_SIZE * SCALE },
    chunkSize: 16,
    voxelSize: VOXEL_SIZE,
    materials: MATERIALS,
  });
  const terrain: VoxelEdit[] = [];
  for (let z = 0; z < world.dimensions.z; z += 1)
    for (let x = 0; x < world.dimensions.x; x += 1) {
      const height = (x + z) % 4 < 2 ? 9 : 8;
      for (let y = 0; y < height; y += 1) terrain.push({ coordinate: { x, y, z }, materialId: 1 });
    }
  world.applyEdits(terrain);
  const truck = {
    id: 'large-checkpoint-north-truck',
    position: { x: 42, y: 5.5, z: ROAD_Z },
    radius: 1,
    armor: 45,
    protectionClass: 'unarmored' as const,
    groundFootprintRadius: 1.25,
    hostileWeapon: 'machine-gun' as const,
  };
  const manpad = {
    id: 'large-checkpoint-north-manpad',
    position: { x: 46, y: 5.05, z: ROAD_Z },
    radius: 0.55,
    armor: 36,
    protectionClass: 'unarmored' as const,
    groundFootprintRadius: 0.6,
    attackProfile: 'infantry' as const,
    hostileWeapon: 'manpad' as const,
  };
  return {
    ...source,
    mission: { ...source.mission, worldSize: { x: WORLD_SIZE, y: 32, z: WORLD_SIZE } },
    world,
    structures: [],
    materials: MATERIALS,
    landmarks: [
      { id: 'pilot-spawn', kind: 'spawn', position: { x: 6, y: 5, z: 6 }, radius: 3 },
      {
        id: 'sortie-extraction',
        kind: 'extraction',
        position: { x: 90, y: 5, z: 90 },
        radius: 3,
      },
    ],
    combat: {
      ...source.combat,
      threats: [truck, manpad],
      supplies: [],
      explosives: [],
      roadRoutes: [],
    },
    equipment: {
      [truck.id]: 'uaz-469',
      [manpad.id]: 'igla',
    },
    ...overrides,
  };
}

function flatWorld(surface: number, height: number): VoxelWorld {
  const world = new VoxelWorld({
    dimensions: { x: WORLD_SIZE * SCALE, y: height, z: WORLD_SIZE * SCALE },
    chunkSize: 16,
    voxelSize: VOXEL_SIZE,
    materials: MATERIALS,
  });
  const terrain: VoxelEdit[] = [];
  for (let z = 0; z < world.dimensions.z; z += 1)
    for (let x = 0; x < world.dimensions.x; x += 1)
      for (let y = 0; y < surface; y += 1) terrain.push({ coordinate: { x, y, z }, materialId: 1 });
  world.applyEdits(terrain);
  return world;
}

function fullWater(): readonly WaterBody[] {
  return [
    {
      id: 'water-everywhere',
      kind: 'lake',
      level: 5,
      spans: Array.from({ length: WORLD_SIZE }, (_, z) => ({ z, minX: 0, maxX: WORLD_SIZE })),
    },
  ];
}

function fullInstallation(): GeneratedInstallation {
  return {
    id: 'installation-reservation',
    kind: 'base',
    bounds: { minX: 0, maxX: WORLD_SIZE, minZ: 0, maxZ: WORLD_SIZE },
    position: { x: WORLD_SIZE / 2, y: 4.5, z: WORLD_SIZE / 2 },
    structureIds: [],
    accessRoad: [],
    targetId: 'target',
  };
}

function physicalBounds(structure: StructureDefinition) {
  const x = structure.cells.map((cell) => cell.x * VOXEL_SIZE);
  const z = structure.cells.map((cell) => cell.z * VOXEL_SIZE);
  return {
    minX: Math.min(...x),
    maxX: Math.max(...x) + VOXEL_SIZE,
    minZ: Math.min(...z),
    maxZ: Math.max(...z) + VOXEL_SIZE,
  };
}

function reservation(id: string, minX: number, maxX: number, minZ: number, maxZ: number) {
  return {
    id,
    cells: [
      { x: minX * SCALE, y: 30, z: minZ * SCALE },
      { x: maxX * SCALE - 1, y: 30, z: maxZ * SCALE - 1 },
    ],
  } satisfies StructureDefinition;
}

function rectanglesOverlap(
  left: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>,
  right: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>,
): boolean {
  return left.minX < right.maxX && left.maxX > right.minX && left.minZ < right.maxZ && left.maxZ > right.minZ;
}

function key({ x, y, z }: Readonly<{ x: number; y: number; z: number }>): string {
  return `${x},${y},${z}`;
}

function checkpointThreatIds(sortie: GeneratedSortie): readonly string[] {
  return (sortie.combat.threats ?? [])
    .map(({ id }) => id)
    .filter((id) => id.startsWith('large-checkpoint-'))
    .sort();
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
