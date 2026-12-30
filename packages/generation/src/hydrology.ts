import type { VoxelCoordinate } from '@voxel-strike/contracts';
import type { StructureDefinition, VoxelEdit } from '@voxel-strike/voxels';

import { expandedRoadSegments, type InfrastructurePoint } from './battlefield-infrastructure.js';
import { coordinateNoise } from './random.js';
import type { GeneratedSortie, WaterBody, WaterSpan } from './types.js';

const WATER_LEVEL = 2.5;
const RIVER_HALF_WIDTH = 4;
const LAKE_RADIUS = 10;
const LEGACY_BATTLEFIELD_SIZE = 256;

interface Segment {
  readonly start: InfrastructurePoint;
  readonly end: InfrastructurePoint;
}

/** Carves bounded fixed-level water and restores real, destructible road crossings. */
export function addExpandedHydrology(sortie: GeneratedSortie): GeneratedSortie {
  const size = battlefieldSize(sortie);
  if (size !== LEGACY_BATTLEFIELD_SIZE && size !== 512 && size !== 1024) {
    throw new RangeError('Expanded hydrology requires a 256-, 512- or 1,024-unit square battlefield.');
  }
  const segments = collectTravelSegments(sortie);
  const river = createRiver(sortie, segments);
  const lake = createLake(sortie, segments, river);
  const bridgeDecks = captureBridgeDecks(sortie, segments, river.spans);
  carveWater(sortie, [river, lake], segments);
  const owned = new Set(
    sortie.structures.flatMap(({ cells }) => cells.map(({ x, y, z }) => `${x},${y},${z}`)),
  );
  const bridgeStructures = bridgeDecks.map((deck, index) => buildBridge(sortie, deck, index, owned));
  return {
    ...sortie,
    structures: [...sortie.structures, ...bridgeStructures],
    waterBodies: Object.freeze([river, lake]),
  };
}

function createRiver(sortie: GeneratedSortie, segments: readonly Segment[]): WaterBody {
  const spans = routeRiver(sortie, segments);
  return Object.freeze({ id: 'river-main', kind: 'river', level: WATER_LEVEL, spans: Object.freeze(spans) });
}

function routeRiver(sortie: GeneratedSortie, segments: readonly Segment[]): WaterSpan[] {
  const size = battlefieldSize(sortie);
  const minimumX = 24;
  const maximumX = size - 24;
  const width = maximumX - minimumX + 1;
  const seedCenter =
    size / 2 - 24 + Math.floor(coordinateNoise(sortie.mission.seed ^ 0x71a4_b39d, 0, 0) * 49);
  const bounds = structureBounds(sortie);
  const predecessors: Int16Array[] = [];
  let costs = new Float64Array(width).fill(Number.POSITIVE_INFINITY);
  for (let z = 0; z < size; z += 1) {
    const target =
      seedCenter + Math.round((coordinateNoise(sortie.mission.seed ^ 0x71a4_b39d, 0, z >> 4) - 0.5) * 16);
    const next = new Float64Array(width).fill(Number.POSITIVE_INFINITY);
    const previous = new Int16Array(width).fill(-1);
    for (let index = 0; index < width; index += 1) {
      const x = minimumX + index;
      if (riverRowReserved(sortie, bounds, x, z)) continue;
      if (z === 0) {
        next[index] = Math.abs(x - target) * 0.1;
        continue;
      }
      let roadPenalty: number | undefined;
      for (let delta = -1; delta <= 1; delta += 1) {
        const prior = index + delta;
        if (prior < 0 || prior >= width || !Number.isFinite(costs[prior]!)) continue;
        if (roadPenalty === undefined) {
          const point = { x, z: z + 0.5 };
          let roadProximity = Number.POSITIVE_INFINITY;
          for (const { start, end } of segments) {
            roadProximity = Math.min(roadProximity, distanceToSegment(point, start, end));
          }
          roadPenalty = Math.max(0, 10 - roadProximity) * 2;
        }
        const cost = costs[prior]! + Math.abs(x - target) * 0.1 + Math.abs(delta) * 0.05 + roadPenalty;
        if (cost < next[index]!) {
          next[index] = cost;
          previous[index] = prior;
        }
      }
    }
    if (![...next].some(Number.isFinite))
      throw new Error(`Unable to route river through protected row ${z}.`);
    predecessors.push(previous);
    costs = next;
  }
  let index = [...costs].reduce(
    (best, cost, candidate, values) => (cost < values[best]! ? candidate : best),
    0,
  );
  const centers = new Array<number>(size);
  for (let row = size - 1; row >= 0; row -= 1) {
    centers[row] = minimumX + index;
    const prior = predecessors[row]![index]!;
    if (row > 0 && prior < 0) throw new Error('Generated river route is discontinuous.');
    if (prior >= 0) index = prior;
  }
  return centers.map((center, z) =>
    Object.freeze({ z, minX: center - RIVER_HALF_WIDTH, maxX: center + RIVER_HALF_WIDTH + 1 }),
  );
}

function structureBounds(sortie: GeneratedSortie) {
  return sortie.structures.map((structure) => {
    const x = structure.cells.map((cell) => cell.x * sortie.world.voxelSize);
    const z = structure.cells.map((cell) => cell.z * sortie.world.voxelSize);
    return {
      minX: Math.min(...x),
      maxX: Math.max(...x) + sortie.world.voxelSize,
      minZ: Math.min(...z),
      maxZ: Math.max(...z) + sortie.world.voxelSize,
    };
  });
}

function riverRowReserved(
  sortie: GeneratedSortie,
  bounds: readonly Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>[],
  x: number,
  z: number,
): boolean {
  const clearance = RIVER_HALF_WIDTH + 5;
  if (
    sortie.landmarks.some(
      (landmark) =>
        Math.hypot(x - landmark.position.x, z + 0.5 - landmark.position.z) <= landmark.radius + clearance,
    )
  )
    return true;
  return bounds.some(
    (bound) =>
      x + clearance > bound.minX &&
      x - clearance < bound.maxX &&
      z + 1 > bound.minZ - clearance &&
      z < bound.maxZ + clearance,
  );
}

function createLake(sortie: GeneratedSortie, segments: readonly Segment[], river: WaterBody): WaterBody {
  const bounds = structureBounds(sortie);
  const size = battlefieldSize(sortie);
  const candidates =
    size === LEGACY_BATTLEFIELD_SIZE
      ? [48, 80, 112, 144, 176, 208].flatMap((z) => [40, 72, 104, 152, 184, 216].map((x) => ({ x, z })))
      : sequence(48, size - 48, 32).flatMap((z) => sequence(40, size - 40, 32).map((x) => ({ x, z })));
  const center = candidates
    .filter((point) => !spansOverlap(createLakeSpans(point), river.spans, 4))
    .map((point) => ({
      point,
      score: Math.min(
        minimumLandmarkDistance(sortie, point),
        ...segments.map((segment) => distanceToSegment(point, segment.start, segment.end)),
        ...bounds.map((bound) => distanceToBounds(point, bound)),
      ),
    }))
    .filter(({ score }) => score > LAKE_RADIUS + 4)
    .sort((left, right) => right.score - left.score)[0]?.point;
  if (center === undefined) throw new Error('Unable to place lake clear of generated roads and sites.');
  const spans = createLakeSpans(center);
  return Object.freeze({
    id: 'lake-secondary',
    kind: 'lake',
    level: WATER_LEVEL,
    spans: Object.freeze(spans),
  });
}

function createLakeSpans(center: InfrastructurePoint): WaterSpan[] {
  const spans: WaterSpan[] = [];
  for (let z = center.z - LAKE_RADIUS; z <= center.z + LAKE_RADIUS; z += 1) {
    const halfWidth = Math.floor(Math.sqrt(LAKE_RADIUS ** 2 - (z - center.z) ** 2));
    spans.push(Object.freeze({ z, minX: center.x - halfWidth, maxX: center.x + halfWidth + 1 }));
  }
  return spans;
}

function spansOverlap(left: readonly WaterSpan[], right: readonly WaterSpan[], clearance: number): boolean {
  const rightByRow = new Map(right.map((span) => [span.z, span]));
  return left.some((span) => {
    for (let z = span.z - clearance; z <= span.z + clearance; z += 1) {
      const other = rightByRow.get(z);
      if (other && span.maxX + clearance > other.minX && span.minX - clearance < other.maxX) return true;
    }
    return false;
  });
}

function carveWater(
  sortie: GeneratedSortie,
  bodies: readonly WaterBody[],
  segments: readonly Segment[],
): void {
  const size = battlefieldSize(sortie);
  const scale = 1 / sortie.world.voxelSize;
  const bounds = structureBounds(sortie);
  const targets = new Map<string, { x: number; z: number; top: number; wet: boolean }>();
  const setTarget = (x: number, z: number, top: number, wet: boolean): void => {
    if (x < 0 || z < 0 || x >= size || z >= size) return;
    const key = `${x},${z}`;
    const current = targets.get(key);
    if (!current || top < current.top) targets.set(key, { x, z, top, wet: wet || current?.wet === true });
  };
  const edits: VoxelEdit[] = [];
  for (const body of bodies) {
    for (const span of body.spans) {
      for (let x = span.minX; x < span.maxX; x += 1) {
        setTarget(x, span.z, WATER_LEVEL - 1, true);
        for (let dz = -3; dz <= 3; dz += 1) {
          for (let dx = -3; dx <= 3; dx += 1) {
            const distance = Math.hypot(dx, dz);
            if (distance === 0 || distance > 3) continue;
            setTarget(x + dx, span.z + dz, WATER_LEVEL + distance * 0.75, false);
          }
        }
      }
    }
  }
  for (const target of targets.values()) {
    if (!target.wet && shoreProtected(sortie, bounds, segments, target)) continue;
    const targetTop = Math.round(target.top * scale);
    for (let fineZ = target.z * scale; fineZ < (target.z + 1) * scale; fineZ += 1) {
      for (let fineX = target.x * scale; fineX < (target.x + 1) * scale; fineX += 1) {
        const top = sortie.world.getColumnSurfaceHeight(fineX, fineZ) ?? targetTop;
        for (let y = targetTop; y < top; y += 1) {
          if (sortie.world.getVoxel(fineX, y, fineZ) !== 0) {
            edits.push({ coordinate: { x: fineX, y, z: fineZ }, materialId: 0 });
          }
        }
      }
    }
  }
  sortie.world.applyEdits(edits);
}

function battlefieldSize(sortie: GeneratedSortie): number {
  const { x, z } = sortie.mission.worldSize;
  if (x !== z || !Number.isSafeInteger(x)) {
    throw new RangeError('Expanded hydrology requires an integer square battlefield.');
  }
  return x;
}

function sequence(start: number, end: number, step: number): number[] {
  const values: number[] = [];
  for (let value = start; value <= end; value += step) values.push(value);
  return values;
}

function shoreProtected(
  sortie: GeneratedSortie,
  bounds: readonly Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>[],
  segments: readonly Segment[],
  point: InfrastructurePoint,
): boolean {
  const center = { x: point.x + 0.5, z: point.z + 0.5 };
  if (segments.some((segment) => distanceToSegment(center, segment.start, segment.end) <= 4.25)) return true;
  if (
    sortie.landmarks.some(
      (landmark) =>
        Math.hypot(center.x - landmark.position.x, center.z - landmark.position.z) <= landmark.radius + 1,
    )
  )
    return true;
  return bounds.some(
    (bound) =>
      center.x >= bound.minX - 1 &&
      center.x <= bound.maxX + 1 &&
      center.z >= bound.minZ - 1 &&
      center.z <= bound.maxZ + 1,
  );
}

interface BridgeColumn {
  readonly x: number;
  readonly z: number;
  readonly top: number;
  readonly wet: boolean;
}

interface BridgeDeck {
  readonly columns: readonly BridgeColumn[];
}

function captureBridgeDecks(
  sortie: GeneratedSortie,
  segments: readonly Segment[],
  riverSpans: readonly WaterSpan[],
): readonly BridgeDeck[] {
  const scale = 1 / sortie.world.voxelSize;
  const allColumns = new Map<string, BridgeColumn>();
  for (const segment of segments) {
    const dx = segment.end.x - segment.start.x;
    const dz = segment.end.z - segment.start.z;
    const lengthSquared = dx * dx + dz * dz;
    const candidates: (BridgeColumn & { along: number; wet: boolean })[] = [];
    for (
      let z = Math.floor((Math.min(segment.start.z, segment.end.z) - 4) * scale);
      z <= Math.ceil((Math.max(segment.start.z, segment.end.z) + 4) * scale);
      z += 1
    ) {
      for (
        let x = Math.floor((Math.min(segment.start.x, segment.end.x) - 4) * scale);
        x <= Math.ceil((Math.max(segment.start.x, segment.end.x) + 4) * scale);
        x += 1
      ) {
        const point = { x: (x + 0.5) / scale, z: (z + 0.5) / scale };
        if (distanceToSegment(point, segment.start, segment.end) > 4) continue;
        const along =
          lengthSquared === 0
            ? 0
            : ((point.x - segment.start.x) * dx + (point.z - segment.start.z) * dz) /
              Math.sqrt(lengthSquared);
        const top = sortie.world.getColumnSurfaceHeight(x, z);
        if (top !== undefined) {
          // routeRiver emits one span per row in ascending order from zero.
          const span = riverSpans[Math.floor(point.z)];
          const wet = span !== undefined && point.x >= span.minX && point.x < span.maxX;
          candidates.push({ x, z, top, along, wet });
        }
      }
    }
    const wet = candidates.filter(({ wet }) => wet);
    if (wet.length === 0) continue;
    const minimumAlong = Math.min(...wet.map(({ along }) => along)) - 4;
    const maximumAlong = Math.max(...wet.map(({ along }) => along)) + 4;
    for (const { x, z, top, along, wet: columnWet } of candidates) {
      if (along < minimumAlong || along > maximumAlong) continue;
      const key = `${x},${z}`;
      const current = allColumns.get(key);
      allColumns.set(key, { x, z, top, wet: columnWet || current?.wet === true });
    }
  }
  if (allColumns.size === 0) throw new Error('Generated river does not cross the connected road network.');
  return connectedBridgeDecks(allColumns);
}

function connectedBridgeDecks(columns: ReadonlyMap<string, BridgeColumn>): BridgeDeck[] {
  const remaining = new Map(columns);
  const decks: BridgeDeck[] = [];
  while (remaining.size > 0) {
    const first = remaining.entries().next().value as [string, BridgeColumn] | undefined;
    if (!first) break;
    remaining.delete(first[0]);
    const queue = [first[1]];
    const connected: BridgeColumn[] = [];
    for (let index = 0; index < queue.length; index += 1) {
      const column = queue[index]!;
      connected.push(column);
      for (const key of [
        `${column.x - 1},${column.z}`,
        `${column.x + 1},${column.z}`,
        `${column.x},${column.z - 1}`,
        `${column.x},${column.z + 1}`,
      ]) {
        const neighbor = remaining.get(key);
        if (!neighbor) continue;
        remaining.delete(key);
        queue.push(neighbor);
      }
    }
    decks.push({ columns: connected });
  }
  return decks;
}

function buildBridge(
  sortie: GeneratedSortie,
  plan: BridgeDeck,
  index: number,
  existingOwnership: Set<string>,
): StructureDefinition {
  const scale = 1 / sortie.world.voxelSize;
  const cells: VoxelCoordinate[] = [];
  const edits: VoxelEdit[] = [];
  const occupied = new Set<string>();
  const add = (coordinate: VoxelCoordinate, materialId: number): void => {
    const key = `${coordinate.x},${coordinate.y},${coordinate.z}`;
    if (occupied.has(key) || existingOwnership.has(key)) return;
    occupied.add(key);
    existingOwnership.add(key);
    cells.push(coordinate);
    edits.push({ coordinate, materialId });
  };
  const topByColumn = new Map(plan.columns.map((column) => [`${column.x},${column.z}`, column.top]));
  const bedTop = Math.round((WATER_LEVEL - 1) * scale);
  const pierInterval = Math.max(1, Math.round(6 * scale));
  const pierWidth = Math.max(1, Math.round(scale));
  const wetColumns = plan.columns.filter(({ wet }) => wet);
  const pierOriginX = Math.min(...wetColumns.map(({ x }) => x));
  const pierOriginZ = Math.min(...wetColumns.map(({ z }) => z));
  for (const column of plan.columns) {
    const neighborMinimum = Math.min(
      column.top,
      ...[
        [column.x - 1, column.z],
        [column.x + 1, column.z],
        [column.x, column.z - 1],
        [column.x, column.z + 1],
      ].map(([x, z]) => topByColumn.get(`${x},${z}`) ?? column.top),
    );
    for (let y = Math.max(bedTop, neighborMinimum - 1); y < column.top; y += 1) {
      add({ x: column.x, y, z: column.z }, 2);
    }
    const pierStation =
      column.wet &&
      (column.x - pierOriginX) % pierInterval < pierWidth &&
      (column.z - pierOriginZ) % pierInterval < pierWidth;
    if (pierStation) {
      for (let y = bedTop; y < column.top - 1; y += 1) add({ x: column.x, y, z: column.z }, 3);
    }
  }
  sortie.world.applyEdits(edits);
  return Object.freeze({
    id: `water-bridge-${String(index + 1).padStart(2, '0')}`,
    cells: Object.freeze(cells),
  });
}

function collectTravelSegments(sortie: GeneratedSortie): readonly Segment[] {
  const find = (id: string) => sortie.landmarks.find(({ id: candidate }) => candidate === id)?.position;
  const supplies = sortie.landmarks.filter(({ kind }) => kind === 'supply').map(({ position }) => position);
  const objective = sortie.landmarks.find(({ kind }) => kind === 'objective')?.position;
  const patrol = sortie.combat.threats?.find(
    ({ patrol: candidate }) => candidate?.kind === 'scout-loop',
  )?.patrol;
  const roads = expandedRoadSegments({
    spawn: find('pilot-spawn'),
    service: find('service-shelter'),
    forwardSupply: supplies[0],
    wall: find('checkpoint-wall'),
    bunker: find('bunker-redoubt'),
    deepSupply: supplies[1],
    warehouse: find('warehouse-hammer'),
    objective,
    tower: find('watchtower-kite'),
    extraction: find('sortie-extraction'),
    patrolAccess: patrol?.waypoints[0],
  }).map(([start, end]) => ({ start, end }));
  const patrolSegments =
    patrol?.waypoints.map((start, index, waypoints) => ({
      start,
      end: waypoints[(index + 1) % waypoints.length]!,
    })) ?? [];
  return [...roads, ...patrolSegments];
}

function minimumLandmarkDistance(sortie: GeneratedSortie, point: InfrastructurePoint): number {
  return Math.min(
    ...sortie.landmarks.map(
      (landmark) =>
        Math.hypot(point.x - landmark.position.x, point.z - landmark.position.z) - landmark.radius,
    ),
  );
}

function distanceToSegment(
  point: InfrastructurePoint,
  start: InfrastructurePoint,
  end: InfrastructurePoint,
): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return Math.hypot(point.x - start.x, point.z - start.z);
  const ratio = Math.max(
    0,
    Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared),
  );
  return Math.hypot(point.x - (start.x + dx * ratio), point.z - (start.z + dz * ratio));
}

function distanceToBounds(
  point: InfrastructurePoint,
  bounds: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>,
): number {
  return Math.hypot(
    Math.max(bounds.minX - point.x, 0, point.x - bounds.maxX),
    Math.max(bounds.minZ - point.z, 0, point.z - bounds.maxZ),
  );
}
