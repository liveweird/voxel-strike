import {
  CONTRACT_FORMAT_VERSION,
  SIMULATION_TICKS_PER_SECOND,
  type MaterialDefinition,
  type MissionDefinition,
  type MissionObjective,
  type VoxelCoordinate,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { CombatDefinition, SupplyDefinition, ThreatDefinition } from '@voxel-strike/simulation';
import { VoxelWorld, surfaceHeight, type StructureDefinition, type VoxelEdit } from '@voxel-strike/voxels';

import { SeededRandom, assertSeed, coordinateNoise } from './random.js';
import type { GeneratedLandmark, GeneratedSortie } from './types.js';

export const GENERATOR_ID = 'desert-sortie-generator';
export const GENERATOR_VERSION = '1.0.0';

const WORLD_SIZE = 128;
const WORLD_HEIGHT = 32;
const SAND = 1;
const ROCK = 2;
const CONCRETE = 3;
const METAL = 4;
const NORMAL_CLEARANCE = 9;
const HOVER_CLEARANCE = 3.25;

const MATERIALS: readonly MaterialDefinition[] = Object.freeze([
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: SAND,
    key: 'dune-sand',
    solid: true,
    blastResistance: 0.18,
    color: Object.freeze({ r: 0.74, g: 0.48, b: 0.22, a: 1 }),
  }),
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: ROCK,
    key: 'desert-rock',
    solid: true,
    blastResistance: 0.72,
    color: Object.freeze({ r: 0.38, g: 0.31, b: 0.24, a: 1 }),
  }),
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: CONCRETE,
    key: 'weathered-concrete',
    solid: true,
    blastResistance: 0.56,
    color: Object.freeze({ r: 0.48, g: 0.49, b: 0.44, a: 1 }),
  }),
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: METAL,
    key: 'painted-metal',
    solid: true,
    blastResistance: 0.74,
    color: Object.freeze({ r: 0.27, g: 0.34, b: 0.29, a: 1 }),
  }),
]);

interface Point2 {
  readonly x: number;
  readonly z: number;
}

interface StructurePlacement {
  readonly definition: StructureDefinition;
  readonly center: Point2;
  readonly radius: number;
}

export function generateSortie(seed: number): GeneratedSortie {
  assertSeed(seed);
  const random = new SeededRandom(seed);
  const world = new VoxelWorld({
    dimensions: { x: WORLD_SIZE, y: WORLD_HEIGHT, z: WORLD_SIZE },
    chunkSize: 16,
    materials: MATERIALS,
  });
  generateTerrain(world, seed);

  const spawn = jitter(random, { x: 20, z: 20 }, 2);
  const extraction = jitter(random, { x: 22, z: 40 }, 2);
  const pickup = jitter(random, { x: 46, z: 62 }, 3);
  const bunkerCenter = jitter(random, { x: 91, z: 35 }, 3);
  const warehouseCenter = jitter(random, { x: 91, z: 94 }, 3);
  const towerCenter = jitter(random, { x: 40, z: 93 }, 3);
  const wallCenter = jitter(random, { x: 66, z: 70 }, 2);
  const forwardSupply = jitter(random, { x: 51, z: 27 }, 2);
  const deepSupply = jitter(random, { x: 108, z: 69 }, 2);
  const serviceShelter = { x: spawn.x + 15, z: spawn.z - 9 };

  for (const [center, radius] of [
    [spawn, 7],
    [extraction, 7],
    [pickup, 6],
    [bunkerCenter, 8],
    [warehouseCenter, 9],
    [towerCenter, 6],
    [wallCenter, 7],
    [forwardSupply, 5],
    [deepSupply, 5],
    [serviceShelter, 5],
  ] as const) {
    flattenPad(world, center, radius, terrainHeight(seed, center.x, center.z));
  }

  // The friendly staging area and extraction site are real, destructible surface materials.
  paintHelipad(world, spawn, true);
  paintHelipad(world, extraction, false);
  paintTrack(world, spawn, extraction);
  paintTrack(world, spawn, serviceShelter);
  paintTrack(world, serviceShelter, forwardSupply);

  const occupiedStructureCells = new Set<string>();
  const placements = [
    placeHollowBuilding(
      world,
      occupiedStructureCells,
      'service-shelter',
      serviceShelter,
      7,
      5,
      2,
      METAL,
      CONCRETE,
    ),
    placeHollowBuilding(
      world,
      occupiedStructureCells,
      'bunker-redoubt',
      bunkerCenter,
      9,
      7,
      3,
      CONCRETE,
      CONCRETE,
    ),
    placeHollowBuilding(
      world,
      occupiedStructureCells,
      'warehouse-hammer',
      warehouseCenter,
      11,
      8,
      4,
      CONCRETE,
      METAL,
    ),
    placeWatchTower(world, occupiedStructureCells, 'watchtower-kite', towerCenter),
    placeLowWall(world, occupiedStructureCells, 'checkpoint-wall', wallCenter, random.boolean()),
  ];
  const structures = placements.map(({ definition }) => definition);

  const threatPoints = [
    { id: 'turret-north', point: offset(bunkerCenter, 11, 3), armor: 65 },
    { id: 'turret-south', point: offset(warehouseCenter, -12, -2), armor: 75 },
    { id: 'turret-watch', point: offset(towerCenter, 8, -8), armor: 55 },
  ] as const;
  for (const threat of threatPoints)
    flattenPad(world, threat.point, 2, terrainHeight(seed, threat.point.x, threat.point.z));
  const threats: ThreatDefinition[] = threatPoints.map(({ id, point, armor }) => {
    const radius = 1.25;
    return {
      id,
      position: { x: point.x + 0.5, y: ground(world, point) + radius, z: point.z + 0.5 },
      radius,
      armor,
    };
  });

  const supplies: SupplyDefinition[] = [
    makeSupply(world, 'supply-forward', forwardSupply, {
      armor: 30,
      cannonAmmo: 160,
      rockets: 4,
      fuelTicks: 3_600,
    }),
    makeSupply(world, 'supply-deep', deepSupply, {
      armor: 45,
      cannonAmmo: 220,
      rockets: 6,
      fuelTicks: 5_400,
    }),
  ];

  const pickupPosition = groundPosition(world, pickup);
  const secondaryObjective: MissionObjective = random.boolean()
    ? {
        id: 'rescue-surveyor',
        type: 'rescue',
        personId: 'surveyor-one',
        pickupPosition,
      }
    : {
        id: 'retrieve-field-codes',
        type: 'retrieve',
        itemId: 'field-code-case',
        pickupPosition,
      };
  const objectives: [MissionObjective, ...MissionObjective[]] = [
    {
      id: 'silence-air-defense',
      type: 'destroy',
      targetIds: ['turret-north', 'turret-south'],
      requiredCount: 2,
    },
    secondaryObjective,
  ];
  const spawnGround = ground(world, spawn);
  const extractionPosition = groundPosition(world, extraction);
  const mission: MissionDefinition = {
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: `desert-sortie-${seed.toString(16).padStart(8, '0')}`,
    source: {
      type: 'seeded',
      generatorId: GENERATOR_ID,
      generatorVersion: GENERATOR_VERSION,
    },
    seed,
    biome: 'desert',
    worldSize: { x: WORLD_SIZE, y: WORLD_HEIGHT, z: WORLD_SIZE },
    spawnPosition: { x: spawn.x + 0.5, y: spawnGround + NORMAL_CLEARANCE, z: spawn.z + 0.5 },
    extractionPosition,
    objectives,
  };

  const combat: CombatDefinition = {
    playerId: 'pilot-one',
    flightSpawn: {
      playerId: 'pilot-one',
      position: mission.spawnPosition,
      yawRadians: Math.PI / 4,
      aimRadians: Math.PI / 4,
      tick: 0,
    },
    resources: {
      armor: 100,
      fuelTicks: SIMULATION_TICKS_PER_SECOND * 60 * 6,
      cannonAmmo: 500,
      rockets: 16,
    },
    resourceCapacities: {
      armor: 100,
      fuelTicks: SIMULATION_TICKS_PER_SECOND * 60 * 8,
      cannonAmmo: 700,
      rockets: 24,
    },
    threats,
    supplies,
  };

  const landmarks: GeneratedLandmark[] = [
    landmark(world, 'pilot-spawn', 'spawn', spawn, 7),
    landmark(world, 'sortie-extraction', 'extraction', extraction, 7),
    {
      ...landmark(
        world,
        secondaryObjective.type === 'rescue' ? secondaryObjective.personId : secondaryObjective.itemId,
        'objective',
        pickup,
        6,
      ),
      objectiveId: secondaryObjective.id,
    },
    ...placements.map(({ definition, center, radius }) =>
      landmark(world, definition.id, 'structure', center, radius),
    ),
    ...threats.map((threat) => ({
      id: threat.id,
      kind: 'threat' as const,
      position: { ...threat.position },
      radius: threat.radius,
    })),
    ...supplies.map((supply) => ({
      id: supply.id,
      kind: 'supply' as const,
      position: { ...supply.position },
      radius: supply.radius,
    })),
  ];

  return {
    mission,
    world,
    structures,
    combat,
    materials: MATERIALS,
    landmarks,
  };
}

function generateTerrain(world: VoxelWorld, seed: number): void {
  for (let z = 0; z < WORLD_SIZE; z += 1) {
    const edits: VoxelEdit[] = [];
    for (let x = 0; x < WORLD_SIZE; x += 1) {
      const height = terrainHeight(seed, x, z);
      const rockyOutcrop = height >= 8 && coordinateNoise(seed, x >> 2, z >> 2) > 0.63;
      for (let y = 0; y < height; y += 1) {
        edits.push({
          coordinate: { x, y, z },
          materialId: y < height - 2 || rockyOutcrop ? ROCK : SAND,
        });
      }
    }
    world.applyEdits(edits);
  }
}

function paintHelipad(world: VoxelWorld, center: Point2, marked: boolean): void {
  const top = ground(world, center) - 1;
  const edits: VoxelEdit[] = [];
  for (let z = -5; z <= 5; z += 1) {
    for (let x = -5; x <= 5; x += 1) {
      if (Math.hypot(x, z) > 5.4) continue;
      const helipadMark =
        marked && ((Math.abs(x) === 2 && Math.abs(z) <= 3) || (z === 0 && Math.abs(x) <= 2));
      const rim = Math.hypot(x, z) > 4.3;
      edits.push({
        coordinate: { x: center.x + x, y: top, z: center.z + z },
        materialId: helipadMark || rim ? METAL : CONCRETE,
      });
    }
  }
  world.applyEdits(edits);
}

function paintTrack(world: VoxelWorld, start: Point2, end: Point2): void {
  const steps = Math.max(Math.abs(end.x - start.x), Math.abs(end.z - start.z));
  const edits: VoxelEdit[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const fraction = step / Math.max(steps, 1);
    const x = Math.round(start.x + (end.x - start.x) * fraction);
    const z = Math.round(start.z + (end.z - start.z) * fraction);
    if (Math.hypot(x - start.x, z - start.z) < 6 || Math.hypot(x - end.x, z - end.z) < 6) continue;
    // Two narrow tire tracks conform to the stepped terrain without changing altitude.
    const alongX = Math.abs(end.x - start.x) >= Math.abs(end.z - start.z);
    for (const offset of [-1, 1]) {
      const trackX = alongX ? x : x + offset;
      const trackZ = alongX ? z + offset : z;
      const y = ground(world, { x: trackX, z: trackZ }) - 1;
      edits.push({ coordinate: { x: trackX, y, z: trackZ }, materialId: ROCK });
    }
  }
  world.applyEdits(edits);
}

function terrainHeight(seed: number, x: number, z: number): number {
  const phase = ((seed >>> 0) / 0x1_0000_0000) * Math.PI * 2;
  const broad = Math.sin(x * 0.075 + phase) * 1.4 + Math.cos(z * 0.064 - phase * 0.7) * 1.2;
  const cross = Math.sin((x + z) * 0.041 + phase * 1.7) * 0.8;
  const detail = (coordinateNoise(seed, x >> 2, z >> 2) - 0.5) * 1.4;
  return Math.max(3, Math.min(9, Math.round(5.5 + broad + cross + detail)));
}

function flattenPad(world: VoxelWorld, center: Point2, radius: number, height: number): void {
  const edits: VoxelEdit[] = [];
  for (let z = center.z - radius; z <= center.z + radius; z += 1) {
    for (let x = center.x - radius; x <= center.x + radius; x += 1) {
      for (let y = 0; y < WORLD_HEIGHT; y += 1) {
        edits.push({ coordinate: { x, y, z }, materialId: y < height ? (y < height - 2 ? ROCK : SAND) : 0 });
      }
    }
  }
  world.applyEdits(edits);
}

function placeHollowBuilding(
  world: VoxelWorld,
  occupied: Set<string>,
  id: string,
  center: Point2,
  width: number,
  depth: number,
  wallHeight: number,
  wallMaterial: number,
  roofMaterial: number,
): StructurePlacement {
  const minX = center.x - Math.floor(width / 2);
  const minZ = center.z - Math.floor(depth / 2);
  const maxX = minX + width - 1;
  const maxZ = minZ + depth - 1;
  const baseY = ground(world, center);
  const cells: VoxelCoordinate[] = [];
  const edits: VoxelEdit[] = [];
  const doorX = center.x;
  for (let y = baseY; y < baseY + wallHeight; y += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const wall = x === minX || x === maxX || z === minZ || z === maxZ;
        const door = z === minZ && (x === doorX || x === doorX + 1) && y < baseY + 2;
        if (wall && !door) addStructureCell(cells, edits, occupied, { x, y, z }, wallMaterial);
      }
    }
  }
  for (let z = minZ; z <= maxZ; z += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      addStructureCell(cells, edits, occupied, { x, y: baseY + wallHeight, z }, roofMaterial);
    }
  }
  world.applyEdits(edits);
  return { definition: { id, cells }, center, radius: Math.ceil(Math.hypot(width, depth) / 2) };
}

function placeWatchTower(
  world: VoxelWorld,
  occupied: Set<string>,
  id: string,
  center: Point2,
): StructurePlacement {
  const baseY = ground(world, center);
  const platformY = baseY + 6;
  const cells: VoxelCoordinate[] = [];
  const edits: VoxelEdit[] = [];
  for (const x of [center.x - 2, center.x + 2]) {
    for (const z of [center.z - 2, center.z + 2]) {
      for (let y = baseY; y < platformY; y += 1) {
        addStructureCell(cells, edits, occupied, { x, y, z }, METAL);
      }
    }
  }
  for (let z = center.z - 2; z <= center.z + 2; z += 1) {
    for (let x = center.x - 2; x <= center.x + 2; x += 1) {
      addStructureCell(cells, edits, occupied, { x, y: platformY, z }, CONCRETE);
    }
  }
  world.applyEdits(edits);
  return { definition: { id, cells }, center, radius: 4 };
}

function placeLowWall(
  world: VoxelWorld,
  occupied: Set<string>,
  id: string,
  center: Point2,
  alongX: boolean,
): StructurePlacement {
  const baseY = ground(world, center);
  const cells: VoxelCoordinate[] = [];
  const edits: VoxelEdit[] = [];
  for (let offsetValue = -6; offsetValue <= 6; offsetValue += 1) {
    for (let y = baseY; y < baseY + 2; y += 1) {
      const coordinate = alongX
        ? { x: center.x + offsetValue, y, z: center.z }
        : { x: center.x, y, z: center.z + offsetValue };
      addStructureCell(cells, edits, occupied, coordinate, CONCRETE);
    }
  }
  world.applyEdits(edits);
  return { definition: { id, cells }, center, radius: 7 };
}

function addStructureCell(
  cells: VoxelCoordinate[],
  edits: VoxelEdit[],
  occupied: Set<string>,
  coordinate: VoxelCoordinate,
  materialId: number,
): void {
  const key = `${coordinate.x},${coordinate.y},${coordinate.z}`;
  if (occupied.has(key)) throw new Error(`Generated overlapping structure cell ${key}.`);
  occupied.add(key);
  cells.push(coordinate);
  edits.push({ coordinate, materialId });
}

function makeSupply(
  world: VoxelWorld,
  id: string,
  point: Point2,
  resources: SupplyDefinition['resources'],
): SupplyDefinition {
  return {
    id,
    position: { x: point.x + 0.5, y: ground(world, point) + HOVER_CLEARANCE, z: point.z + 0.5 },
    radius: 5,
    interactionTicks: SIMULATION_TICKS_PER_SECOND,
    resources,
  };
}

function landmark(
  world: VoxelWorld,
  id: string,
  kind: GeneratedLandmark['kind'],
  point: Point2,
  radius: number,
): GeneratedLandmark {
  return { id, kind, position: groundPosition(world, point), radius };
}

function groundPosition(world: VoxelWorld, point: Point2): WorldVector3 {
  return { x: point.x + 0.5, y: ground(world, point), z: point.z + 0.5 };
}

function ground(world: VoxelWorld, point: Point2): number {
  const height = surfaceHeight(world, point.x + 0.5, point.z + 0.5);
  if (height === undefined) throw new Error(`Generated empty ground at ${point.x},${point.z}.`);
  return height;
}

function jitter(random: SeededRandom, center: Point2, radius: number): Point2 {
  return { x: center.x + random.integer(-radius, radius), z: center.z + random.integer(-radius, radius) };
}

function offset(point: Point2, x: number, z: number): Point2 {
  return { x: point.x + x, z: point.z + z };
}
