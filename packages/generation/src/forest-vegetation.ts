import {
  CONTRACT_FORMAT_VERSION,
  type MaterialDefinition,
  type VoxelCoordinate,
} from '@voxel-strike/contracts';
import {
  surfaceHeight,
  type StructureDefinition,
  type VoxelEdit,
  type VoxelWorld,
} from '@voxel-strike/voxels';

import { SeededRandom } from './random.js';
import { expandedRoadSegments } from './battlefield-infrastructure.js';
import type { GeneratedSortie } from './types.js';

const FOREST_FLOOR = 1;
const WOODLAND_STONE = 2;
const CAMOUFLAGED_CONCRETE = 3;
const OLIVE_METAL = 4;
const CONIFER_FOLIAGE = 5;
const CONIFER_WOOD = 6;
const UNDERSTORY = 7;
const FOREST_SALT = 0x4f19_ba73;
const EDGE_CLEARANCE = 6;
const TREE_COUNT = 88;
const SHRUB_COUNT = 32;
const GROVE_COUNT = 14;
const MAX_PLACEMENT_ATTEMPTS = 4_096;

export const FOREST_MATERIALS: readonly MaterialDefinition[] = Object.freeze([
  material(FOREST_FLOOR, 'mossy-forest-floor', 0.18, 0.31, 0.43, 0.22),
  material(WOODLAND_STONE, 'woodland-road-stone', 0.72, 0.43, 0.36, 0.26),
  material(CAMOUFLAGED_CONCRETE, 'weathered-concrete', 0.56, 0.31, 0.36, 0.27),
  material(OLIVE_METAL, 'painted-metal', 0.74, 0.22, 0.29, 0.2),
  material(CONIFER_FOLIAGE, 'conifer-foliage', 0.08, 0.16, 0.34, 0.2),
  material(CONIFER_WOOD, 'conifer-wood', 0.2, 0.28, 0.19, 0.11),
  material(UNDERSTORY, 'forest-understory', 0.04, 0.27, 0.39, 0.16),
]);

interface Point2 {
  readonly x: number;
  readonly z: number;
}

interface ProtectedSegment {
  readonly start: Point2;
  readonly end: Point2;
  readonly radius: number;
}

interface ForestPlan {
  readonly definition: StructureDefinition;
  readonly edits: readonly VoxelEdit[];
  readonly anchor: Point2;
  readonly radius: number;
}

interface Grove extends Point2 {
  readonly spread: number;
}

/** Adds clustered, authoritative woodland without moving any authored mission content. */
export function decorateForest(sortie: GeneratedSortie): GeneratedSortie {
  if (sortie.mission.biome !== 'desert')
    throw new RangeError('Forest decoration requires a desert camp base.');
  resolvePalette(sortie);
  const random = new SeededRandom((sortie.mission.seed ^ FOREST_SALT) >>> 0);
  const occupied = new Set(sortie.structures.flatMap(({ cells }) => cells.map(coordinateKey)));
  const protectedSegments = collectProtectedSegments(sortie);
  const structureBounds = [
    ...sortie.structures.map((structure) => horizontalBounds(sortie.world, structure)),
    ...(sortie.installations?.map(({ bounds }) => bounds) ?? []),
  ];
  const spawn = sortie.landmarks.find(({ id }) => id === 'pilot-spawn')?.position;
  if (spawn === undefined) throw new RangeError('Forest decoration requires a pilot spawn landmark.');
  const inwardX = spawn.x < sortie.mission.worldSize.x / 2 ? 1 : -1;
  const inwardZ = spawn.z < sortie.mission.worldSize.z / 2 ? 1 : -1;
  const stagingGroves: readonly Grove[] = [
    { x: spawn.x + inwardX * 18, z: spawn.z + inwardZ * 7, spread: 5 },
    { x: spawn.x + inwardX * 7, z: spawn.z + inwardZ * 18, spread: 5 },
  ];
  const expanded = sortie.mission.worldSize.x > 128;
  const groveCount = expanded ? 24 : GROVE_COUNT;
  const treeCount = expanded ? TREE_COUNT * 2 : TREE_COUNT;
  const shrubCount = expanded ? SHRUB_COUNT * 2 : SHRUB_COUNT;
  const groves: readonly Grove[] = [
    ...stagingGroves,
    ...Array.from({ length: groveCount - 2 }, () => ({
      x: random.integer(EDGE_CLEARANCE + 4, sortie.mission.worldSize.x - EDGE_CLEARANCE - 5),
      z: random.integer(EDGE_CLEARANCE + 4, sortie.mission.worldSize.z - EDGE_CLEARANCE - 5),
      spread: 7,
    })),
  ];
  const accepted: ForestPlan[] = [];

  paintGroveFloors(sortie, groves, protectedSegments, structureBounds);

  placeKind('tree', treeCount, 0);
  placeKind('shrub', shrubCount, treeCount);

  sortie.world.applyEdits(accepted.flatMap(({ edits }) => edits));
  return {
    ...sortie,
    mission: { ...sortie.mission, biome: 'forest' },
    structures: [...sortie.structures, ...accepted.map(({ definition }) => definition)],
  };

  function placeKind(kind: 'tree' | 'shrub', count: number, idOffset: number): void {
    let placed = 0;
    for (let attempt = 0; attempt < MAX_PLACEMENT_ATTEMPTS && placed < count; attempt += 1) {
      const stagingTarget = kind === 'tree' ? 20 : 10;
      const grove =
        placed < stagingTarget && attempt < 1_024
          ? stagingGroves[attempt % stagingGroves.length]!
          : groves[random.integer(0, groves.length - 1)]!;
      const spread = grove.spread;
      const anchor =
        attempt >= 3_072
          ? {
              x: random.integer(EDGE_CLEARANCE + 2, sortie.mission.worldSize.x - EDGE_CLEARANCE - 3),
              z: random.integer(EDGE_CLEARANCE + 2, sortie.mission.worldSize.z - EDGE_CLEARANCE - 3),
            }
          : {
              x: grove.x + random.integer(-spread, spread),
              z: grove.z + random.integer(-spread, spread),
            };
      const variant = random.integer(0, 3);
      const radius = kind === 'tree' ? 1.25 + variant * 0.25 : 0.65 + variant * 0.05;
      if (
        !hasClearApproach(sortie, anchor, radius, protectedSegments, structureBounds) ||
        accepted.some((plan) => distance(plan.anchor, anchor) < plan.radius + radius + 0.2)
      ) {
        continue;
      }
      const plan = planForestStructure(sortie.world, kind, idOffset + placed, anchor, radius, variant);
      if (plan === undefined || plan.definition.cells.some((cell) => occupied.has(coordinateKey(cell))))
        continue;
      accepted.push(plan);
      for (const cell of plan.definition.cells) occupied.add(coordinateKey(cell));
      placed += 1;
    }
  }
}

function paintGroveFloors(
  sortie: GeneratedSortie,
  groves: readonly Grove[],
  segments: readonly ProtectedSegment[],
  bounds: readonly Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>[],
): void {
  const scale = 1 / sortie.world.voxelSize;
  const patchRadius = 4;
  const radiusCells = Math.round(patchRadius * scale);
  const edits: VoxelEdit[] = [];
  for (const grove of groves) {
    const centerX = Math.round(grove.x * scale);
    const centerZ = Math.round(grove.z * scale);
    for (let z = -radiusCells; z <= radiusCells; z += 1) {
      for (let x = -radiusCells; x <= radiusCells; x += 1) {
        if (x * x + z * z > radiusCells * radiusCells) continue;
        const voxelX = centerX + x;
        const voxelZ = centerZ + z;
        const point = {
          x: (voxelX + 0.5) * sortie.world.voxelSize,
          z: (voxelZ + 0.5) * sortie.world.voxelSize,
        };
        if (!hasClearApproach(sortie, point, 0, segments, bounds)) continue;
        const height = sortie.world.getColumnSurfaceHeight(voxelX, voxelZ);
        if (height === undefined || sortie.world.getVoxel(voxelX, height - 1, voxelZ) !== FOREST_FLOOR)
          continue;
        edits.push({ coordinate: { x: voxelX, y: height - 1, z: voxelZ }, materialId: UNDERSTORY });
      }
    }
  }
  sortie.world.applyEdits(edits);
}

function planForestStructure(
  world: VoxelWorld,
  kind: 'tree' | 'shrub',
  index: number,
  anchor: Point2,
  radius: number,
  variant: number,
): ForestPlan | undefined {
  const voxelSize = world.voxelSize;
  const scale = 1 / voxelSize;
  const surface = surfaceHeight(world, anchor.x + voxelSize / 2, anchor.z + voxelSize / 2);
  if (surface === undefined) return undefined;
  const start: VoxelCoordinate = {
    x: Math.round(anchor.x / voxelSize),
    y: Math.round(surface / voxelSize),
    z: Math.round(anchor.z / voxelSize),
  };
  const cells = new Map<string, VoxelEdit>();
  if (kind === 'tree') planConifer(cells, start, scale, radius, 4.5 + variant * 0.5);
  else planShrub(cells, start, scale, radius, variant);
  const maxCells = kind === 'tree' ? (voxelSize === 0.5 ? 512 : 4_096) : voxelSize === 0.5 ? 32 : 256;
  const edits = supportedForestEdits(world, cells, start.y, maxCells);
  if (edits === undefined) return undefined;
  return {
    definition: {
      id: `forest-${kind}-${String(index + 1).padStart(2, '0')}`,
      cells: edits.map(({ coordinate }) => coordinate),
    },
    edits,
    anchor,
    radius,
  };
}

export function supportedForestEdits(
  world: VoxelWorld,
  cells: ReadonlyMap<string, VoxelEdit>,
  rootY: number,
  maxCells: number,
): readonly VoxelEdit[] | undefined {
  const edits = [...cells.values()].sort(compareEdits);
  const owned = new Set(edits.map(({ coordinate }) => coordinateKey(coordinate)));
  if (
    edits.length === 0 ||
    edits.length > maxCells ||
    !isFaceConnected(edits) ||
    edits.some(
      ({ coordinate }) =>
        !insideWorld(world, coordinate) || world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0,
    ) ||
    rootY === 0 ||
    edits
      .filter(({ coordinate }) => coordinate.y === rootY)
      .some(
        ({ coordinate }) =>
          !world.isSolidMaterial(world.getVoxel(coordinate.x, coordinate.y - 1, coordinate.z)),
      ) ||
    edits.some(({ coordinate }) => {
      if (coordinate.y === rootY) return false;
      const below = { x: coordinate.x, y: coordinate.y - 1, z: coordinate.z };
      return (
        !owned.has(coordinateKey(below)) && world.isSolidMaterial(world.getVoxel(below.x, below.y, below.z))
      );
    })
  ) {
    return undefined;
  }
  return edits;
}

function planConifer(
  cells: Map<string, VoxelEdit>,
  start: VoxelCoordinate,
  scale: number,
  radiusWorld: number,
  heightWorld: number,
): void {
  const height = Math.round(heightWorld * scale);
  const crownBottom = Math.round(2 * scale);
  const trunkWidth = Math.max(1, Math.round(0.5 * scale));
  for (let y = 0; y < height; y += 1) {
    const widthAtHeight = y === 0 ? 1 : trunkWidth;
    for (let z = 0; z < widthAtHeight; z += 1) {
      for (let x = 0; x < widthAtHeight; x += 1) {
        addCell(cells, { x: start.x + x, y: start.y + y, z: start.z + z }, CONIFER_WOOD);
      }
    }
  }
  const tierDepth = Math.max(2, Math.round(0.75 * scale));
  for (let y = crownBottom; y < height; y += 1) {
    const progress = (y - crownBottom) / Math.max(1, height - crownBottom - 1);
    const taper = 1 - progress * 0.82;
    const tier = (y - crownBottom) % tierDepth;
    const layeredScale = tier === 0 ? 1 : 0.78 + (tier / tierDepth) * 0.12;
    const radius = Math.max(0.3 * scale, radiusWorld * scale * taper * layeredScale);
    const limit = Math.ceil(radius);
    for (let z = -limit; z <= limit; z += 1) {
      for (let x = -limit; x <= limit; x += 1) {
        if (x * x + z * z <= radius * radius + 0.15) {
          addCell(cells, { x: start.x + x, y: start.y + y, z: start.z + z }, CONIFER_FOLIAGE);
        }
      }
    }
  }
}

function planShrub(
  cells: Map<string, VoxelEdit>,
  start: VoxelCoordinate,
  scale: number,
  radiusWorld: number,
  variant: number,
): void {
  const height = Math.max(1, Math.round((0.7 + variant * 0.12) * scale));
  for (let y = 0; y < height; y += 1) addCell(cells, { ...start, y: start.y + y }, CONIFER_WOOD);
  const radius = radiusWorld * scale;
  const centerY = start.y + height - 1;
  const verticalRadius = Math.max(1, 0.4 * scale);
  const limit = Math.ceil(radius);
  const verticalLimit = Math.ceil(verticalRadius);
  for (let y = -verticalLimit; y <= verticalLimit; y += 1) {
    if (centerY + y < start.y) continue;
    for (let z = -limit; z <= limit; z += 1) {
      for (let x = -limit; x <= limit; x += 1) {
        if ((x * x + z * z) / radius ** 2 + (y * y) / verticalRadius ** 2 <= 1) {
          addCell(cells, { x: start.x + x, y: centerY + y, z: start.z + z }, UNDERSTORY);
        }
      }
    }
  }
}

function collectProtectedSegments(sortie: GeneratedSortie): readonly ProtectedSegment[] {
  const segments: ProtectedSegment[] = [];
  const find = (id: string) => sortie.landmarks.find(({ id: candidate }) => candidate === id)?.position;
  const spawn = find('pilot-spawn');
  const extraction = find('sortie-extraction');
  const service = find('service-shelter');
  const objective = sortie.landmarks.find(({ kind }) => kind === 'objective')?.position;
  const supplies = sortie.landmarks.filter(({ kind }) => kind === 'supply').map(({ position }) => position);
  const threats = sortie.combat.threats ?? [];
  if (spawn && extraction) segments.push({ start: spawn, end: extraction, radius: 4.5 });
  if (spawn && service) segments.push({ start: spawn, end: service, radius: 4.5 });
  if (objective && extraction) segments.push({ start: objective, end: extraction, radius: 4.5 });
  if (service) for (const supply of supplies) segments.push({ start: service, end: supply, radius: 4.5 });
  if (sortie.mission.worldSize.x > 128) {
    const wall = find('checkpoint-wall');
    const bunker = find('bunker-redoubt');
    const warehouse = find('warehouse-hammer');
    const tower = find('watchtower-kite');
    const patrolAccess = threats.find(({ patrol: candidate }) => candidate !== undefined)?.patrol
      ?.waypoints[0];
    segments.push(
      ...expandedRoadSegments({
        spawn,
        service,
        forwardSupply: supplies[0],
        wall,
        bunker,
        deepSupply: supplies[1],
        warehouse,
        objective,
        tower,
        extraction,
        patrolAccess,
      }).map(([start, end]) => ({ start, end, radius: 4.5 })),
    );
  }
  if (spawn) for (const threat of threats) segments.push({ start: spawn, end: threat.position, radius: 3.5 });
  const patrol = threats.find(({ patrol: candidate }) => candidate?.kind === 'scout-loop')?.patrol;
  if (patrol?.kind === 'scout-loop') {
    for (let index = 0; index < patrol.waypoints.length; index += 1) {
      segments.push({
        start: patrol.waypoints[index]!,
        end: patrol.waypoints[(index + 1) % patrol.waypoints.length]!,
        radius: 3,
      });
    }
  }
  for (const installation of sortie.installations ?? []) {
    segments.push(
      ...installation.accessRoad.slice(1).map((end, index) => ({
        start: installation.accessRoad[index]!,
        end,
        radius: 3.5,
      })),
    );
  }
  return segments;
}

export function createForestSiteCheck(sortie: GeneratedSortie): (point: Point2, radius: number) => boolean {
  const segments = collectProtectedSegments(sortie);
  const bounds = [
    ...sortie.structures.map((structure) => horizontalBounds(sortie.world, structure)),
    ...(sortie.installations?.map((installation) => installation.bounds) ?? []),
  ];
  return (point, radius) => hasClearApproach(sortie, point, radius, segments, bounds);
}

function hasClearApproach(
  sortie: GeneratedSortie,
  point: Point2,
  radius: number,
  segments: readonly ProtectedSegment[],
  bounds: readonly Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>[],
): boolean {
  const protectedRadius = radius + sortie.world.voxelSize;
  if (
    sortie.waterBodies?.some(({ spans }) =>
      spans.some(
        (span) =>
          span.z + 1 > point.z - protectedRadius &&
          span.z < point.z + protectedRadius &&
          span.maxX > point.x - protectedRadius &&
          span.minX < point.x + protectedRadius,
      ),
    )
  )
    return false;
  const edge = EDGE_CLEARANCE + protectedRadius;
  if (
    point.x < edge ||
    point.z < edge ||
    point.x > sortie.mission.worldSize.x - edge ||
    point.z > sortie.mission.worldSize.z - edge
  )
    return false;
  if (
    sortie.landmarks.some(
      (landmark) => distance(point, landmark.position) < landmark.radius + protectedRadius + 1.5,
    )
  )
    return false;
  if (
    segments.some(
      (segment) => distanceToSegment(point, segment.start, segment.end) < segment.radius + protectedRadius,
    )
  )
    return false;
  return !bounds.some(
    ({ minX, maxX, minZ, maxZ }) =>
      point.x >= minX - protectedRadius - 1 &&
      point.x <= maxX + protectedRadius + 1 &&
      point.z >= minZ - protectedRadius - 1 &&
      point.z <= maxZ + protectedRadius + 1,
  );
}

function resolvePalette(sortie: GeneratedSortie): void {
  for (const expected of FOREST_MATERIALS) {
    const actual = sortie.world.getMaterial(expected.id);
    if (actual?.key !== expected.key)
      throw new RangeError(`Forest decoration requires material ${expected.key}.`);
  }
}

export function material(
  id: number,
  key: string,
  blastResistance: number,
  r: number,
  g: number,
  b: number,
): MaterialDefinition {
  return Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id,
    key,
    solid: true,
    blastResistance,
    color: Object.freeze({ r, g, b, a: 1 }),
  });
}

function horizontalBounds(world: VoxelWorld, structure: StructureDefinition) {
  const x = structure.cells.map((coordinate) => coordinate.x * world.voxelSize);
  const z = structure.cells.map((coordinate) => coordinate.z * world.voxelSize);
  return {
    minX: Math.min(...x),
    maxX: Math.max(...x) + world.voxelSize,
    minZ: Math.min(...z),
    maxZ: Math.max(...z) + world.voxelSize,
  };
}

function distanceToSegment(point: Point2, start: Point2, end: Point2): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return distance(point, start);
  const ratio = Math.max(
    0,
    Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared),
  );
  return Math.hypot(point.x - (start.x + dx * ratio), point.z - (start.z + dz * ratio));
}

function distance(first: Point2, second: Point2): number {
  return Math.hypot(first.x - second.x, first.z - second.z);
}

export function addCell(
  cells: Map<string, VoxelEdit>,
  coordinate: VoxelCoordinate,
  materialId: number,
): void {
  cells.set(coordinateKey(coordinate), { coordinate, materialId });
}

function isFaceConnected(edits: readonly VoxelEdit[]): boolean {
  const remaining = new Set(edits.map(({ coordinate }) => coordinateKey(coordinate)));
  const first = edits[0]?.coordinate;
  if (!first) return false;
  const queue = [first];
  remaining.delete(coordinateKey(first));
  for (let index = 0; index < queue.length; index += 1) {
    const coordinate = queue[index]!;
    for (const neighbor of [
      { x: coordinate.x - 1, y: coordinate.y, z: coordinate.z },
      { x: coordinate.x + 1, y: coordinate.y, z: coordinate.z },
      { x: coordinate.x, y: coordinate.y - 1, z: coordinate.z },
      { x: coordinate.x, y: coordinate.y + 1, z: coordinate.z },
      { x: coordinate.x, y: coordinate.y, z: coordinate.z - 1 },
      { x: coordinate.x, y: coordinate.y, z: coordinate.z + 1 },
    ]) {
      if (remaining.delete(coordinateKey(neighbor))) queue.push(neighbor);
    }
  }
  return remaining.size === 0;
}

function insideWorld(world: VoxelWorld, coordinate: VoxelCoordinate): boolean {
  return (
    coordinate.x >= 0 &&
    coordinate.x < world.dimensions.x &&
    coordinate.y >= 0 &&
    coordinate.y < world.dimensions.y &&
    coordinate.z >= 0 &&
    coordinate.z < world.dimensions.z
  );
}

export function coordinateKey({ x, y, z }: VoxelCoordinate): string {
  return `${x},${y},${z}`;
}
function compareEdits(left: VoxelEdit, right: VoxelEdit): number {
  return (
    left.coordinate.z - right.coordinate.z ||
    left.coordinate.y - right.coordinate.y ||
    left.coordinate.x - right.coordinate.x
  );
}
