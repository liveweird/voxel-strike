import {
  CONTRACT_FORMAT_VERSION,
  type MaterialDefinition,
  type VoxelCoordinate,
} from '@voxel-strike/contracts';
import type { StructureDefinition, VoxelEdit, VoxelWorld } from '@voxel-strike/voxels';
import { surfaceHeight } from '@voxel-strike/voxels';

import { SeededRandom } from './random.js';
import { expandedRoadSegments } from './battlefield-infrastructure.js';
import type { GeneratedLandmark, GeneratedSortie } from './types.js';

const FOLIAGE = 5;
const WOOD = 6;
const GRASS = 7;
const DETAIL_SALT = 0x7a31_d4e9;
const EDGE_CLEARANCE = 5;
const MAX_PLACEMENT_ATTEMPTS = 1_024;

export const DESERT_DETAIL_MATERIALS: readonly MaterialDefinition[] = Object.freeze([
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: FOLIAGE,
    key: 'arid-shrub-foliage',
    solid: true,
    blastResistance: 0.08,
    color: Object.freeze({ r: 0.29, g: 0.31, b: 0.16, a: 1 }),
  }),
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: WOOD,
    key: 'desert-scrub-wood',
    solid: true,
    blastResistance: 0.2,
    color: Object.freeze({ r: 0.32, g: 0.23, b: 0.14, a: 1 }),
  }),
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: GRASS,
    key: 'sun-dried-grass',
    solid: true,
    blastResistance: 0.04,
    color: Object.freeze({ r: 0.48, g: 0.4, b: 0.19, a: 1 }),
  }),
]);

type DetailKind = 'shrub' | 'grass' | 'rock';

interface Point2 {
  readonly x: number;
  readonly z: number;
}

interface DetailPlan {
  readonly definition: StructureDefinition;
  readonly edits: readonly VoxelEdit[];
  readonly anchor: Point2;
}

interface ProtectedSegment {
  readonly start: Point2;
  readonly end: Point2;
  readonly radius: number;
}

/** Adds sparse, destructible desert detail through a version-specific material palette. */
export function decorateDesert(sortie: GeneratedSortie): GeneratedSortie {
  if (sortie.mission.biome !== 'desert') throw new RangeError('Desert detail requires a desert sortie.');
  const palette = resolvePalette(sortie);
  const random = new SeededRandom((sortie.mission.seed ^ DETAIL_SALT) >>> 0);
  const occupied = new Set(sortie.structures.flatMap(({ cells }) => cells.map(coordinateKey)));
  const protectedSegments = collectProtectedSegments(sortie);
  const structureBounds = [
    ...sortie.structures.map((structure) => horizontalBounds(sortie.world, structure)),
    ...(sortie.installations?.map(({ bounds }) => bounds) ?? []),
  ];
  const accepted: DetailPlan[] = [];
  const densityMultiplier = sortie.mission.worldSize.x >= 512 ? 3 : sortie.mission.worldSize.x > 128 ? 2 : 1;
  const targets = [
    { kind: 'shrub' as const, count: (24 + random.integer(0, 24)) * densityMultiplier, spacing: 2.25 },
    { kind: 'grass' as const, count: (8 + random.integer(0, 4)) * densityMultiplier, spacing: 1.25 },
    { kind: 'rock' as const, count: (4 + random.integer(0, 3)) * densityMultiplier, spacing: 3 },
  ];

  for (const target of targets) {
    let placed = 0;
    for (let attempt = 0; attempt < MAX_PLACEMENT_ATTEMPTS && placed < target.count; attempt += 1) {
      const anchor = {
        x: random.integer(EDGE_CLEARANCE, sortie.mission.worldSize.x - EDGE_CLEARANCE - 1),
        z: random.integer(EDGE_CLEARANCE, sortie.mission.worldSize.z - EDGE_CLEARANCE - 1),
      };
      const variant = random.integer(0, 3);
      if (
        !hasClearApproach(
          anchor,
          target.spacing,
          sortie.landmarks,
          protectedSegments,
          structureBounds,
          sortie.waterBodies,
        ) ||
        !hasGentleTerrain(sortie.world, anchor) ||
        accepted.some((plan) => distance(plan.anchor, anchor) < target.spacing)
      ) {
        continue;
      }
      const plan = planDetail(sortie.world, target.kind, placed, anchor, variant, palette);
      if (
        plan === undefined ||
        plan.definition.cells.some((coordinate) => occupied.has(coordinateKey(coordinate)))
      ) {
        continue;
      }
      accepted.push(plan);
      for (const coordinate of plan.definition.cells) occupied.add(coordinateKey(coordinate));
      placed += 1;
    }
    if (placed !== target.count) {
      throw new Error(`Unable to place the requested ${target.kind} detail budget.`);
    }
  }

  sortie.world.applyEdits(accepted.flatMap(({ edits }) => edits));
  return { ...sortie, structures: [...sortie.structures, ...accepted.map(({ definition }) => definition)] };
}

function hasGentleTerrain(world: VoxelWorld, point: Point2): boolean {
  const sampleOffset = 1;
  const centerOffset = world.voxelSize / 2;
  const sampleOffsets: readonly Point2[] = [
    { x: 0, z: 0 },
    { x: -sampleOffset, z: 0 },
    { x: sampleOffset, z: 0 },
    { x: 0, z: -sampleOffset },
    { x: 0, z: sampleOffset },
    { x: -sampleOffset, z: -sampleOffset },
    { x: -sampleOffset, z: sampleOffset },
    { x: sampleOffset, z: -sampleOffset },
    { x: sampleOffset, z: sampleOffset },
  ];
  const heights: number[] = [];
  for (const offset of sampleOffsets) {
    const height = surfaceHeight(world, point.x + offset.x + centerOffset, point.z + offset.z + centerOffset);
    if (height === undefined) return false;
    heights.push(height);
  }
  return Math.max(...heights) - Math.min(...heights) <= 1;
}

function resolvePalette(
  sortie: GeneratedSortie,
): Readonly<Record<'foliage' | 'wood' | 'grass' | 'rock', number>> {
  const byKey = new Map(sortie.materials.map((material) => [material.key, material]));
  const find = (key: string): number => {
    const material = byKey.get(key);
    if (material === undefined || sortie.world.getMaterial(material.id)?.key !== key) {
      throw new RangeError(`Desert detail requires material ${key} in the generated world palette.`);
    }
    return material.id;
  };
  return Object.freeze({
    foliage: find('arid-shrub-foliage'),
    wood: find('desert-scrub-wood'),
    grass: find('sun-dried-grass'),
    rock: find('desert-rock'),
  });
}

function planDetail(
  world: VoxelWorld,
  kind: DetailKind,
  index: number,
  anchor: Point2,
  variant: number,
  palette: Readonly<Record<'foliage' | 'wood' | 'grass' | 'rock', number>>,
): DetailPlan | undefined {
  const voxelSize = world.voxelSize;
  const scale = 1 / voxelSize;
  const surface = surfaceHeight(world, anchor.x + voxelSize / 2, anchor.z + voxelSize / 2);
  if (surface === undefined) return undefined;
  const start = {
    x: Math.round(anchor.x / voxelSize),
    y: Math.round(surface / voxelSize),
    z: Math.round(anchor.z / voxelSize),
  };
  const cells = new Map<string, VoxelEdit>();
  if (kind === 'shrub') planShrub(cells, start, scale, variant, palette);
  if (kind === 'grass') planGrass(cells, start, scale, variant, palette.grass);
  if (kind === 'rock') planRock(cells, start, scale, variant, palette.rock);
  const edits = [...cells.values()].sort(compareEdits);
  if (
    edits.length === 0 ||
    !isFaceConnected(edits) ||
    edits.some(
      ({ coordinate }) =>
        !insideWorld(world, coordinate) || world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0,
    ) ||
    start.y === 0 ||
    !world.isSolidMaterial(world.getVoxel(start.x, start.y - 1, start.z))
  ) {
    return undefined;
  }
  const id = `desert-${kind}-${String(index + 1).padStart(2, '0')}`;
  return { definition: { id, cells: edits.map(({ coordinate }) => coordinate) }, edits, anchor };
}

function planShrub(
  cells: Map<string, VoxelEdit>,
  start: VoxelCoordinate,
  scale: number,
  variant: number,
  palette: Readonly<Record<'foliage' | 'wood', number>>,
): void {
  const trunkHeight = Math.max(1, Math.round((0.6 + variant * 0.08) * scale));
  for (let y = 0; y < trunkHeight; y += 1) addCell(cells, { ...start, y: start.y + y }, palette.wood);
  const radius = (0.65 + variant * 0.08) * scale;
  const verticalRadius = Math.max(1, (0.42 + variant * 0.04) * scale);
  const crownY = start.y + trunkHeight - 1;
  const limit = Math.ceil(radius);
  const verticalLimit = Math.ceil(verticalRadius);
  for (let y = -verticalLimit; y <= verticalLimit; y += 1) {
    if (crownY + y < start.y) continue;
    for (let z = -limit; z <= limit; z += 1) {
      for (let x = -limit; x <= limit; x += 1) {
        const irregularity = ((x * 17 + z * 31 + variant * 13) & 3) * 0.05;
        const normalized = (x * x + z * z) / (radius * radius) + (y * y) / verticalRadius ** 2;
        if (normalized <= 1.05 - irregularity) {
          addCell(cells, { x: start.x + x, y: crownY + y, z: start.z + z }, palette.foliage);
        }
      }
    }
  }
}

function planGrass(
  cells: Map<string, VoxelEdit>,
  start: VoxelCoordinate,
  scale: number,
  variant: number,
  materialId: number,
): void {
  const height = Math.max(1, Math.round((0.5 + variant * 0.08) * scale));
  for (let y = 0; y < height; y += 1) addCell(cells, { ...start, y: start.y + y }, materialId);
  if (scale >= 2) {
    const top = start.y + height - 1;
    const direction = variant % 2 === 0 ? { x: 1, z: 0 } : { x: 0, z: 1 };
    addCell(cells, { x: start.x + direction.x, y: top, z: start.z + direction.z }, materialId);
    addCell(cells, { x: start.x - direction.x, y: top, z: start.z - direction.z }, materialId);
  }
}

function planRock(
  cells: Map<string, VoxelEdit>,
  start: VoxelCoordinate,
  scale: number,
  variant: number,
  materialId: number,
): void {
  const horizontalRadius = (0.7 + variant * 0.1) * scale;
  const verticalRadius = Math.max(1, (0.45 + variant * 0.06) * scale);
  const horizontalLimit = Math.ceil(horizontalRadius);
  const verticalLimit = Math.ceil(verticalRadius);
  for (let y = 0; y <= verticalLimit; y += 1) {
    for (let z = -horizontalLimit; z <= horizontalLimit; z += 1) {
      for (let x = -horizontalLimit; x <= horizontalLimit; x += 1) {
        const skewedX = x + (variant % 2 === 0 ? z * 0.2 : 0);
        const normalized =
          (skewedX * skewedX + z * z) / horizontalRadius ** 2 + (y * y) / verticalRadius ** 2;
        if (normalized <= 1) addCell(cells, { x: start.x + x, y: start.y + y, z: start.z + z }, materialId);
      }
    }
  }
}

function addCell(cells: Map<string, VoxelEdit>, coordinate: VoxelCoordinate, materialId: number): void {
  cells.set(coordinateKey(coordinate), { coordinate, materialId });
}

function isFaceConnected(edits: readonly VoxelEdit[]): boolean {
  const remaining = new Set(edits.map(({ coordinate }) => coordinateKey(coordinate)));
  const first = edits[0]?.coordinate;
  if (first === undefined) return false;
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
      const key = coordinateKey(neighbor);
      if (!remaining.delete(key)) continue;
      queue.push(neighbor);
    }
  }
  return remaining.size === 0;
}

function collectProtectedSegments(sortie: GeneratedSortie): readonly ProtectedSegment[] {
  const segments: ProtectedSegment[] = [];
  const find = (id: string) => sortie.landmarks.find((landmark) => landmark.id === id)?.position;
  const spawn = find('pilot-spawn');
  const extraction = find('sortie-extraction');
  const service = find('service-shelter');
  if (spawn && extraction) segments.push({ start: spawn, end: extraction, radius: 3.5 });
  if (spawn && service) segments.push({ start: spawn, end: service, radius: 3 });
  if (service) {
    for (const supply of sortie.landmarks.filter(({ kind }) => kind === 'supply')) {
      segments.push({ start: service, end: supply.position, radius: 2.5 });
    }
  }
  if (sortie.mission.worldSize.x > 128) {
    const wall = find('checkpoint-wall');
    const bunker = find('bunker-redoubt');
    const warehouse = find('warehouse-hammer');
    const tower = find('watchtower-kite');
    const objective = sortie.landmarks.find(({ kind }) => kind === 'objective')?.position;
    const supplies = sortie.landmarks.filter(({ kind }) => kind === 'supply').map(({ position }) => position);
    const forward = supplies[0];
    const deep = supplies[1];
    const patrolAccess = sortie.combat.threats?.find(({ patrol: candidate }) => candidate !== undefined)
      ?.patrol?.waypoints[0];
    segments.push(
      ...expandedRoadSegments({
        spawn,
        service,
        forwardSupply: forward,
        wall,
        bunker,
        deepSupply: deep,
        warehouse,
        objective,
        tower,
        extraction,
        patrolAccess,
      }).map(([start, end]) => ({ start, end, radius: 3.5 })),
    );
  }
  const patrol = sortie.combat.threats?.find(({ patrol }) => patrol?.kind === 'scout-loop')?.patrol;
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

function hasClearApproach(
  point: Point2,
  spacing: number,
  landmarks: readonly GeneratedLandmark[],
  segments: readonly ProtectedSegment[],
  structures: readonly Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>[],
  waterBodies: GeneratedSortie['waterBodies'],
): boolean {
  if (waterBodies?.some(({ spans }) => intersectsWater(anchorBox(point, spacing), spans))) return false;
  if (landmarks.some((landmark) => distance(point, landmark.position) < landmark.radius + spacing + 1.5)) {
    return false;
  }
  if (
    segments.some(
      (segment) => distanceToSegment(point, segment.start, segment.end) < segment.radius + spacing,
    )
  ) {
    return false;
  }
  return !structures.some(
    ({ minX, maxX, minZ, maxZ }) =>
      point.x >= minX - spacing &&
      point.x <= maxX + spacing &&
      point.z >= minZ - spacing &&
      point.z <= maxZ + spacing,
  );
}

function anchorBox(point: Point2, radius: number) {
  return { minX: point.x - radius, maxX: point.x + radius, minZ: point.z - radius, maxZ: point.z + radius };
}

function intersectsWater(
  bounds: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>,
  spans: NonNullable<GeneratedSortie['waterBodies']>[number]['spans'],
): boolean {
  return spans.some(
    (span) =>
      span.z + 1 > bounds.minZ && span.z < bounds.maxZ && span.maxX > bounds.minX && span.minX < bounds.maxX,
  );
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
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared));
  return Math.hypot(point.x - (start.x + dx * t), point.z - (start.z + dz * t));
}

function distance(first: Point2, second: Point2): number {
  return Math.hypot(first.x - second.x, first.z - second.z);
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

function coordinateKey({ x, y, z }: VoxelCoordinate): string {
  return `${x},${y},${z}`;
}

function compareEdits(left: VoxelEdit, right: VoxelEdit): number {
  return (
    left.coordinate.z - right.coordinate.z ||
    left.coordinate.y - right.coordinate.y ||
    left.coordinate.x - right.coordinate.x
  );
}
