import { CONTRACT_FORMAT_VERSION, type MaterialDefinition } from '@voxel-strike/contracts';
import { VoxelWorld, type VoxelEdit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { addWideInstallationHoverPads } from '../src/wide-installation-hover-pads.js';
import { DESERT_DETAIL_FINE_GENERATOR_VERSION, generateSortie } from '../src/sortie.js';
import type { CapturedRoadNetwork } from '../src/road-convoys.js';
import type { GeneratedSortie } from '../src/types.js';

const VOXEL_SIZE = 0.5;
const SCALE = 2;
const EMPTY_ROADS: CapturedRoadNetwork = [];

describe('wide installation hover pads', () => {
  it.each([
    [0, [322.5, 5, 322.5], [66.5, 4.5, 224.5]],
    [5, [128.5, 4, 160.5], [292.5, 6.5, 362.5]],
    [8, [380.5, 7, 232.5], [300.5, 6.5, 304.5]],
    [11, [301.5, 5, 57.5], [194.5, 5, 344.5]],
    [42, [142.5, 7, 192.5], [222.5, 5, 364.5]],
    [43, [276.5, 5, 418.5], [368.5, 7, 226.5]],
    [67, [294.5, 4, 436.5], [158.5, 6, 222.5]],
    [0xffff_ffff, [192.5, 5, 400.5], [332.5, 6, 216.5]],
  ] as const)(
    'keeps bounded actual pad coverage on Large/Fine seed %i',
    (seed, rescue, retrieve) => {
      const current = generateSortie(seed, '1.59.0');
      const pickups = current.mission.objectives.filter(
        (objective) => objective.type === 'rescue' || objective.type === 'retrieve',
      );
      const moved = pickups.filter(
        (objective) =>
          current.landmarks.find(({ objectiveId }) => objectiveId === objective.id)?.radius === 9.25,
      );

      expect(moved).toHaveLength(2);
      expect(pickup(current, 'rescue-airfield-crew')).toEqual(vector(rescue));
      expect(pickup(current, 'retrieve-base-intelligence')).toEqual(vector(retrieve));
      expect(Math.hypot(rescue[0] - retrieve[0], rescue[2] - retrieve[2])).toBeGreaterThanOrEqual(13);
      for (const objective of moved) {
        const landmark = current.landmarks.find(({ objectiveId }) => objectiveId === objective.id);
        expect(landmark).toMatchObject({ position: objective.pickupPosition, radius: 9.25 });
      }
      const expectedExclusions = current.landmarks
        .filter(({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective')
        .map(({ position, radius }) => ({ position, radius }));
      if (seed === 42) expect(current.combat.cargoDrops).toHaveLength(1);
      for (const cargo of current.combat.cargoDrops ?? []) {
        expect(cargo.excludedAreas).toEqual(expectedExclusions);
      }
    },
    120_000,
  );

  it('raises the core to the highest natural terrain in the complete square rotor envelope', () => {
    const sortie = fixture();
    const occupiedBefore = sortie.world.getStats().occupiedVoxels;
    const oldPickup = pickup(sortie, 'rescue-airfield-crew');
    const highCell = {
      x: Math.floor((oldPickup.x + 5.25) * SCALE),
      z: Math.floor(oldPickup.z * SCALE),
    };
    sortie.world.applyEdits([
      { coordinate: { ...highCell, y: 8 }, materialId: 1 },
      { coordinate: { ...highCell, y: 9 }, materialId: 1 },
      { coordinate: { ...highCell, y: 10 }, materialId: 1 },
      { coordinate: { ...highCell, y: 11 }, materialId: 1 },
    ]);

    const result = addWideInstallationHoverPads(sortie, EMPTY_ROADS);
    const moved = pickup(result, 'rescue-airfield-crew');

    expect(result).not.toBe(sortie);
    expect(moved).toEqual({ x: oldPickup.x, y: 6, z: oldPickup.z });
    expect(result.world.getColumnSurfaceHeight(highCell.x, highCell.z)).toBe(12);
    expect(result.world.getColumnSurfaceHeight(oldPickup.x * SCALE - 1, oldPickup.z * SCALE - 1)).toBe(12);
    expect(result.landmarks.find(({ objectiveId }) => objectiveId === 'rescue-airfield-crew')).toMatchObject({
      position: moved,
      radius: 9.25,
    });
    const other = pickup(result, 'retrieve-base-intelligence');
    expect(Math.hypot(moved.x - other.x, moved.z - other.z)).toBeGreaterThanOrEqual(13);
    expect(result.world.getStats().occupiedVoxels - occupiedBefore).toBeLessThanOrEqual(4_096);
    for (let z = (moved.z - 4.5) * SCALE; z < (moved.z + 4.5) * SCALE; z += 1)
      for (let x = (moved.x - 4.5) * SCALE; x < (moved.x + 4.5) * SCALE; x += 1) {
        expect(result.world.getColumnSurfaceHeight(x, z)).toBe(12);
        expect(result.world.getVoxel(x, 11, z)).toBe(20);
      }
  });

  it('treats the rotor envelope as a square at actor corners and remains inside world bounds', () => {
    const base = fixture();
    const old = pickup(base, 'rescue-airfield-crew');
    const cornerBlocked = {
      ...base,
      combat: {
        ...base.combat,
        threats: [
          {
            id: 'corner-actor',
            position: { x: old.x + 6.6, y: 4, z: old.z + 6.6 },
            radius: 0.2,
            groundFootprintRadius: 0.2,
            armor: 1,
          },
        ],
      },
    };
    const moved = pickup(addWideInstallationHoverPads(cornerBlocked, EMPTY_ROADS), 'rescue-airfield-crew');
    expect(moved).not.toEqual(old);

    const edge = edgeFixture();
    const edgeResult = addWideInstallationHoverPads(edge, EMPTY_ROADS);
    const edgePickup = pickup(edgeResult, 'rescue-airfield-crew');
    expect(edgePickup.x).toBeGreaterThanOrEqual(6.5);
    expect(edgePickup.z).toBeGreaterThanOrEqual(6.5);
  });

  it('preserves terrain and pickup identities when water, roads, or structure ownership blocks every site', () => {
    const cases = [
      fixture({
        waterBodies: [
          {
            id: 'full-lake',
            kind: 'lake',
            level: 4,
            spans: Array.from({ length: 512 }, (_, z) => ({ z, minX: 0, maxX: 512 })),
          },
        ],
      }),
      fixture(),
      fixture({
        structures: [
          {
            id: 'owned-world-reservation',
            cells: [
              { x: 0, y: 40, z: 0 },
              { x: 1_023, y: 40, z: 1_023 },
            ],
          },
        ],
      }),
    ];
    const roads: readonly CapturedRoadNetwork[] = [
      EMPTY_ROADS,
      Array.from({ length: 33 }, (_, index) => [
        { x: 0, z: index * 16 },
        { x: 512, z: index * 16 },
      ]),
      EMPTY_ROADS,
    ];

    for (const [index, sortie] of cases.entries()) {
      const before = sortie.world.getStats();
      const objectives = sortie.mission.objectives;
      expect(addWideInstallationHoverPads(sortie, roads[index]!)).toBe(sortie);
      expect(sortie.world.getStats()).toEqual(before);
      expect(sortie.mission.objectives).toBe(objectives);
    }
  });
});

function fixture(
  overrides: Partial<Pick<GeneratedSortie, 'structures' | 'waterBodies'>> = {},
): GeneratedSortie {
  const source = generateSortie(42, DESERT_DETAIL_FINE_GENERATOR_VERSION);
  const materials: readonly MaterialDefinition[] = [
    material(1, 'ground'),
    material(3, 'weathered-concrete'),
    material(20, 'airfield-asphalt'),
  ];
  const world = new VoxelWorld({
    dimensions: { x: 1_024, y: 64, z: 1_024 },
    chunkSize: 16,
    voxelSize: VOXEL_SIZE,
    materials,
  });
  const edits: VoxelEdit[] = [];
  for (const center of [128.5, 384.5]) {
    for (let z = (center - 40) * SCALE; z < (center + 40) * SCALE; z += 1)
      for (let x = (center - 40) * SCALE; x < (center + 40) * SCALE; x += 1)
        for (let y = 0; y < 8; y += 1) edits.push({ coordinate: { x, y, z }, materialId: 1 });
  }
  world.applyEdits(edits);
  return {
    ...source,
    mission: {
      ...source.mission,
      source: { type: 'seeded', generatorId: 'desert-sortie', generatorVersion: '1.58.0' },
      worldSize: { x: 512, y: 32, z: 512 },
      spawnPosition: { x: 32, y: 4, z: 32 },
      extractionPosition: { x: 480, y: 4, z: 480 },
      objectives: [
        {
          id: 'rescue-airfield-crew',
          type: 'rescue',
          personId: 'airfield-crew',
          pickupPosition: { x: 128.5, y: 4, z: 128.5 },
        },
        {
          id: 'retrieve-base-intelligence',
          type: 'retrieve',
          itemId: 'base-intelligence',
          pickupPosition: { x: 384.5, y: 4, z: 384.5 },
        },
      ],
    },
    world,
    structures: overrides.structures ?? [],
    combat: {
      ...source.combat,
      flightSpawn: { ...source.combat.flightSpawn, position: { x: 32, y: 4, z: 32 } },
      threats: [],
      supplies: [],
      explosives: [],
      roadRoutes: [],
      cargoDrops: [],
      airfieldResponse: undefined,
    },
    materials,
    landmarks: [
      { id: 'spawn', kind: 'spawn', position: { x: 32, y: 4, z: 32 }, radius: 3 },
      { id: 'extraction', kind: 'extraction', position: { x: 480, y: 4, z: 480 }, radius: 3 },
      {
        id: 'airfield-crew',
        kind: 'objective',
        objectiveId: 'rescue-airfield-crew',
        position: { x: 128.5, y: 4, z: 128.5 },
        radius: 3.5,
      },
      {
        id: 'base-intelligence',
        kind: 'objective',
        objectiveId: 'retrieve-base-intelligence',
        position: { x: 384.5, y: 4, z: 384.5 },
        radius: 3.5,
      },
    ],
    installations: [installation('airfield', 128.5), installation('base', 384.5)],
    waterBodies: overrides.waterBodies ?? [],
  };
}

function edgeFixture(): GeneratedSortie {
  const sortie = fixture();
  const edits: VoxelEdit[] = [];
  for (let z = 0; z < 160; z += 1)
    for (let x = 0; x < 160; x += 1)
      for (let y = 0; y < 8; y += 1) edits.push({ coordinate: { x, y, z }, materialId: 1 });
  sortie.world.applyEdits(edits);
  const position = { x: 4.5, y: 4, z: 4.5 };
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      spawnPosition: { x: 256, y: 4, z: 256 },
      objectives: sortie.mission.objectives.map((objective) =>
        objective.id === 'rescue-airfield-crew' && objective.type === 'rescue'
          ? { ...objective, pickupPosition: position }
          : objective,
      ) as GeneratedSortie['mission']['objectives'],
    },
    landmarks: sortie.landmarks.map((landmark) =>
      landmark.kind === 'spawn'
        ? { ...landmark, position: { x: 256, y: 4, z: 256 } }
        : landmark.objectiveId === 'rescue-airfield-crew'
          ? { ...landmark, position }
          : landmark,
    ),
    installations: sortie.installations?.map((site) =>
      site.kind === 'airfield'
        ? {
            ...site,
            bounds: { minX: 0, maxX: 20, minZ: 0, maxZ: 20 },
            position,
          }
        : site,
    ),
  };
}

function installation(kind: 'airfield' | 'base', center: number) {
  return {
    id: `${kind}-installation`,
    kind,
    bounds: { minX: center - 16.5, maxX: center + 16.5, minZ: center - 16.5, maxZ: center + 16.5 },
    position: { x: center, y: 4, z: center },
    structureIds: [],
    accessRoad: [],
    targetId: `${kind}-target`,
  } as const;
}

function pickup(sortie: GeneratedSortie, id: string) {
  const objective = sortie.mission.objectives.find((candidate) => candidate.id === id);
  if (!objective || (objective.type !== 'rescue' && objective.type !== 'retrieve'))
    throw new Error(`Missing pickup ${id}.`);
  return objective.pickupPosition;
}

function vector([x, y, z]: readonly [number, number, number]) {
  return { x, y, z };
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
