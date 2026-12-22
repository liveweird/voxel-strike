import type { VoxelCoordinate } from '@voxel-strike/contracts';
import type { ThreatDefinition } from '@voxel-strike/simulation';
import type { StructureDefinition, VoxelEdit } from '@voxel-strike/voxels';

import {
  installationModuleSize,
  planInstallationModule,
  type InstallationModuleKind,
  type InstallationQuarterTurns,
} from './installation-modules.js';
import { coordinateNoise } from './random.js';
import type { CapturedRoadNetwork } from './road-convoys.js';
import type { GeneratedSortie } from './types.js';

const PLACEMENT_SALT = 0x47c0_57a1;
const ROAD_HALF_WIDTH = 3.5;
const MODULE_CLEARANCE = 0.5;
const ACTOR_CLEARANCE = 0.5;
const EXPLOSIVE_RADIUS = 6.5;
const EXPLOSIVE_CLEARANCE = 1;
const OBJECTIVE_PAD_RADIUS = 4.25;
const PLAYER_PAD_RADIUS = 50;
const PATROL_CLEARANCE = 1;
const MAXIMUM_CANDIDATES_PER_VARIANT = 128;
const MAXIMUM_STRUCTURES = 6;
const MAXIMUM_ADDED_CELLS = 2_048;
const MAXIMUM_FOOTING_HEIGHT = 1;
const CONCRETE = 3;

type Sector = 'north' | 'south';

interface Bounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface Point {
  readonly x: number;
  readonly z: number;
}

interface Segment {
  readonly start: Point;
  readonly end: Point;
  readonly halfWidth: number;
}

interface CircleReservation {
  readonly position: Point;
  readonly radius: number;
}

interface SquareReservation {
  readonly bounds: Bounds;
}

interface ModulePlacement {
  readonly id: string;
  readonly kind: Extract<InstallationModuleKind, 'guard-hut' | 'road-barrier'>;
  readonly origin: Point;
  readonly quarterTurns: InstallationQuarterTurns;
  readonly bounds: Bounds;
}

interface BundleCandidate {
  readonly placements: readonly ModulePlacement[];
  readonly rank: number;
}

interface PlannedModule {
  readonly definition: StructureDefinition;
  readonly edits: readonly VoxelEdit[];
  readonly bounds: Bounds;
}

interface ReservationIndex {
  readonly structures: readonly Bounds[];
  readonly squares: readonly SquareReservation[];
  readonly circles: readonly CircleReservation[];
  readonly installations: readonly Bounds[];
  readonly roads: readonly Segment[];
  readonly patrols: readonly Segment[];
  readonly convoys: readonly Segment[];
}

/**
 * Adds small destructible roadside compounds only for complete Large checkpoint actor pairs.
 * Planning is read-only and bounded; every accepted voxel edit is validated before one world mutation.
 */
export function addLargeCheckpointInfrastructure(
  sortie: GeneratedSortie,
  roads: CapturedRoadNetwork,
): GeneratedSortie {
  if (sortie.world.voxelSize !== 0.5 || roads.length === 0) return sortie;
  const pairs = checkpointPairs(sortie.combat.threats ?? []);
  if (pairs.length === 0) return sortie;

  const reservations = createReservationIndex(sortie, roads);
  const existingStructureIds = new Set(sortie.structures.map(({ id }) => id));
  const acceptedBounds: Bounds[] = [];
  const accepted: PlannedModule[] = [];
  for (const { sector, truck, manpad } of pairs) {
    const midpoint = {
      x: (truck.position.x + manpad.position.x) / 2,
      z: (truck.position.z + manpad.position.z) / 2,
    };
    const road = nearestRoadSegment(midpoint, roads);
    if (!road) continue;
    const candidates = bundleCandidates(sortie, sector, midpoint, road);
    if (
      candidates.full[0]?.placements.some(({ id }) => existingStructureIds.has(id)) ||
      candidates.barriers[0]?.placements.some(({ id }) => existingStructureIds.has(id))
    )
      continue;
    const full = selectCandidate(sortie, candidates.full, reservations, acceptedBounds);
    const selected = full ?? selectCandidate(sortie, candidates.barriers, reservations, acceptedBounds);
    if (!selected) continue;
    const remainingBudget = MAXIMUM_ADDED_CELLS - acceptedCellCount(accepted);
    if (selected.reduce((total, plan) => total + plan.definition.cells.length, 0) > remainingBudget) {
      const fallback = selectCandidate(sortie, candidates.barriers, reservations, acceptedBounds);
      if (!fallback) continue;
      if (fallback.reduce((total, plan) => total + plan.definition.cells.length, 0) > remainingBudget) {
        continue;
      }
      accepted.push(...fallback);
      acceptedBounds.push(...fallback.map(({ bounds }) => bounds));
    } else {
      accepted.push(...selected);
      acceptedBounds.push(...selected.map(({ bounds }) => bounds));
    }
  }
  if (accepted.length === 0) return sortie;
  if (accepted.length > MAXIMUM_STRUCTURES || acceptedCellCount(accepted) > MAXIMUM_ADDED_CELLS) {
    return sortie;
  }

  const edits = accepted.flatMap(({ edits: planEdits }) => planEdits);
  const occupied = new Set<string>();
  for (const { coordinate } of edits) {
    const key = coordinateKey(coordinate);
    if (occupied.has(key) || sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0) {
      return sortie;
    }
    occupied.add(key);
  }
  sortie.world.applyEdits(edits);
  return {
    ...sortie,
    structures: [...sortie.structures, ...accepted.map(({ definition }) => definition)],
  };
}

function checkpointPairs(threats: readonly ThreatDefinition[]): readonly Readonly<{
  sector: Sector;
  truck: ThreatDefinition;
  manpad: ThreatDefinition;
}>[] {
  const byId = new Map(threats.map((threat) => [threat.id, threat]));
  const result: Array<{ sector: Sector; truck: ThreatDefinition; manpad: ThreatDefinition }> = [];
  for (const sector of ['north', 'south'] as const) {
    const truck = byId.get(`large-checkpoint-${sector}-truck`);
    const manpad = byId.get(`large-checkpoint-${sector}-manpad`);
    if (truck && manpad) result.push({ sector, truck, manpad });
  }
  return result;
}

function bundleCandidates(
  sortie: GeneratedSortie,
  sector: Sector,
  midpoint: Point,
  road: Readonly<{ start: Point; end: Point }>,
): Readonly<{ full: readonly BundleCandidate[]; barriers: readonly BundleCandidate[] }> {
  const horizontal = Math.abs(road.end.x - road.start.x) >= Math.abs(road.end.z - road.start.z);
  const tangent = horizontal ? { x: 1, z: 0 } : { x: 0, z: 1 };
  const normal = horizontal ? { x: 0, z: 1 } : { x: -1, z: 0 };
  const rotation: InstallationQuarterTurns = horizontal ? 0 : 1;
  const full: BundleCandidate[] = [];
  const barriers: BundleCandidate[] = [];
  const shifts = [-16, -12, -8, -4, 0, 4, 8, 12, 16];
  for (const side of [-1, 1] as const) {
    for (const shoulder of [4.5, 6.5, 8] as const) {
      for (const sameShoulder of [false, true]) {
        for (const shift of shifts) {
          const barrierOne = placement(
            sortie,
            `large-checkpoint-${sector}-barrier-1`,
            'road-barrier',
            add(midpoint, tangent, shift - 5, normal, side * shoulder),
            rotation,
          );
          const barrierTwo = placement(
            sortie,
            `large-checkpoint-${sector}-barrier-2`,
            'road-barrier',
            add(midpoint, tangent, shift + 5, normal, (sameShoulder ? side : -side) * shoulder),
            rotation,
          );
          const hut = placement(
            sortie,
            `large-checkpoint-${sector}-guard-hut`,
            'guard-hut',
            add(midpoint, tangent, shift + 3, normal, side * (shoulder + 3)),
            rotation,
          );
          const rank = coordinateNoise(
            sortie.mission.seed ^
              PLACEMENT_SALT ^
              (sector === 'north' ? 0 : 0x9e37) ^
              (sameShoulder ? 0x51de : 0),
            Math.round((midpoint.x + shift + shoulder) * 2),
            Math.round((midpoint.z + side * (shoulder + 3)) * 2),
          );
          barriers.push({ placements: [barrierOne, barrierTwo], rank });
          full.push({ placements: [hut, barrierOne, barrierTwo], rank });
        }
      }
    }
  }
  const order = (left: BundleCandidate, right: BundleCandidate) =>
    left.rank - right.rank ||
    left.placements[0]!.origin.z - right.placements[0]!.origin.z ||
    left.placements[0]!.origin.x - right.placements[0]!.origin.x;
  return {
    full: full.slice(0, MAXIMUM_CANDIDATES_PER_VARIANT).sort(order),
    barriers: barriers.slice(0, MAXIMUM_CANDIDATES_PER_VARIANT).sort(order),
  };
}

function placement(
  sortie: GeneratedSortie,
  id: string,
  kind: ModulePlacement['kind'],
  center: Point,
  quarterTurns: InstallationQuarterTurns,
): ModulePlacement {
  const size = installationModuleSize(kind, quarterTurns);
  const origin = {
    x: align(center.x - size.x / 2, sortie.world.voxelSize),
    z: align(center.z - size.z / 2, sortie.world.voxelSize),
  };
  return {
    id,
    kind,
    origin,
    quarterTurns,
    bounds: { minX: origin.x, maxX: origin.x + size.x, minZ: origin.z, maxZ: origin.z + size.z },
  };
}

function selectCandidate(
  sortie: GeneratedSortie,
  candidates: readonly BundleCandidate[],
  reservations: ReservationIndex,
  acceptedBounds: readonly Bounds[],
): readonly PlannedModule[] | undefined {
  for (const candidate of candidates) {
    if (!candidateRectanglesAreSeparated(candidate.placements)) continue;
    if (candidate.placements.some(({ bounds }) => conflicts(sortie, bounds, reservations, acceptedBounds)))
      continue;
    const plans = candidate.placements.map((module) => planSupportedModule(sortie, module));
    if (plans.every((plan): plan is PlannedModule => plan !== undefined)) return plans;
  }
  return undefined;
}

function planSupportedModule(sortie: GeneratedSortie, module: ModulePlacement): PlannedModule | undefined {
  const scale = 1 / sortie.world.voxelSize;
  const minimumX = Math.round(module.bounds.minX * scale);
  const maximumX = Math.round(module.bounds.maxX * scale);
  const minimumZ = Math.round(module.bounds.minZ * scale);
  const maximumZ = Math.round(module.bounds.maxZ * scale);
  const surfaces: number[] = [];
  for (let z = minimumZ; z < maximumZ; z += 1)
    for (let x = minimumX; x < maximumX; x += 1) {
      const surface = sortie.world.getColumnSurfaceHeight(x, z);
      if (surface === undefined || !sortie.world.isSolidMaterial(sortie.world.getVoxel(x, surface - 1, z))) {
        return undefined;
      }
      surfaces.push(surface);
    }
  const baseY = Math.max(...surfaces);
  const minimumSurface = Math.min(...surfaces);
  if ((baseY - minimumSurface) * sortie.world.voxelSize > MAXIMUM_FOOTING_HEIGHT) return undefined;

  const plan = planInstallationModule({
    id: module.id,
    kind: module.kind,
    origin: {
      x: module.origin.x,
      y: baseY * sortie.world.voxelSize,
      z: module.origin.z,
    },
    quarterTurns: module.quarterTurns,
    voxelSize: sortie.world.voxelSize as 0.5,
  });
  if (plan.edits.some(({ coordinate }) => !withinWorld(sortie, coordinate))) return undefined;
  if (
    plan.edits.some(({ coordinate }) => sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0)
  )
    return undefined;

  const footings: VoxelEdit[] = [];
  const roots = plan.definition.cells.filter(({ y }) => y === baseY);
  for (const root of roots) {
    const surface = sortie.world.getColumnSurfaceHeight(root.x, root.z);
    if (surface === undefined || surface > baseY || baseY - surface > MAXIMUM_FOOTING_HEIGHT * scale) {
      return undefined;
    }
    for (let y = surface; y < baseY; y += 1) {
      if (sortie.world.getVoxel(root.x, y, root.z) !== 0) return undefined;
      footings.push({ coordinate: { x: root.x, y, z: root.z }, materialId: CONCRETE });
    }
  }
  const edits = [...footings, ...plan.edits].sort((left, right) =>
    compareCoordinates(left.coordinate, right.coordinate),
  );
  const cells = edits.map(({ coordinate }) => coordinate);
  if (new Set(cells.map(coordinateKey)).size !== cells.length) return undefined;
  return { definition: { id: plan.definition.id, cells }, edits, bounds: module.bounds };
}

function createReservationIndex(sortie: GeneratedSortie, roads: CapturedRoadNetwork): ReservationIndex {
  const structures = sortie.structures.map((structure) => structureBounds(sortie, structure));
  const squares: SquareReservation[] = (sortie.combat.threats ?? []).map(
    ({ position, groundFootprintRadius, radius }) => {
      const footprint = (groundFootprintRadius ?? radius) + ACTOR_CLEARANCE;
      return {
        bounds: {
          minX: position.x - footprint,
          maxX: position.x + footprint,
          minZ: position.z - footprint,
          maxZ: position.z + footprint,
        },
      };
    },
  );
  const circles: CircleReservation[] = [
    ...(sortie.combat.supplies ?? []).map(({ position, radius }) => ({
      position,
      radius: radius + MODULE_CLEARANCE,
    })),
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'objective')
      .map(({ position, radius }) => ({ position, radius: Math.max(radius, OBJECTIVE_PAD_RADIUS) })),
    ...sortie.mission.objectives
      .filter((objective) => objective.type === 'rescue' || objective.type === 'retrieve')
      .map(({ pickupPosition }) => ({ position: pickupPosition, radius: OBJECTIVE_PAD_RADIUS })),
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'spawn' || kind === 'extraction')
      .map(({ position }) => ({ position, radius: PLAYER_PAD_RADIUS })),
    ...(sortie.combat.explosives ?? []).map(({ position }) => ({
      position,
      radius: EXPLOSIVE_RADIUS + EXPLOSIVE_CLEARANCE,
    })),
  ];
  const installations = (sortie.installations ?? []).map(({ bounds }) => bounds);
  const capturedRoads = segmentsFromPaths(roads, ROAD_HALF_WIDTH);
  const patrols: Segment[] = [];
  for (const threat of sortie.combat.threats ?? []) {
    if (threat.aerial) {
      patrols.push(...segmentsFromPath(threat.aerial.waypoints, threat.radius + PATROL_CLEARANCE, true));
    } else if (threat.patrol) {
      patrols.push(
        ...segmentsFromPath(
          threat.patrol.waypoints,
          (threat.groundFootprintRadius ?? threat.radius) + PATROL_CLEARANCE,
          true,
        ),
      );
    }
  }
  const convoys = (sortie.combat.roadRoutes ?? []).flatMap((route) =>
    segmentsFromPath(route.waypoints, route.footprintRadius + PATROL_CLEARANCE, false),
  );
  return { structures, squares, circles, installations, roads: capturedRoads, patrols, convoys };
}

function conflicts(
  sortie: GeneratedSortie,
  bounds: Bounds,
  reservations: ReservationIndex,
  acceptedBounds: readonly Bounds[],
): boolean {
  if (
    bounds.minX < 0 ||
    bounds.minZ < 0 ||
    bounds.maxX > sortie.mission.worldSize.x ||
    bounds.maxZ > sortie.mission.worldSize.z
  )
    return true;
  if (
    [...reservations.structures, ...acceptedBounds].some((reserved) =>
      overlaps(expand(bounds, MODULE_CLEARANCE), reserved),
    )
  )
    return true;
  if (reservations.squares.some(({ bounds: reserved }) => overlaps(bounds, reserved))) return true;
  if (reservations.circles.some(({ position, radius }) => overlapsCircle(bounds, position, radius))) {
    return true;
  }
  if (reservations.installations.some((reserved) => overlaps(expand(bounds, MODULE_CLEARANCE), reserved)))
    return true;
  if (
    [...reservations.roads, ...reservations.patrols, ...reservations.convoys].some((segment) =>
      segmentIntersectsBounds(segment.start, segment.end, expand(bounds, segment.halfWidth)),
    )
  )
    return true;
  return overlapsWater(sortie, bounds);
}

function candidateRectanglesAreSeparated(placements: readonly ModulePlacement[]): boolean {
  return placements.every((placement, index) =>
    placements
      .slice(index + 1)
      .every((other) => !overlaps(expand(placement.bounds, MODULE_CLEARANCE), other.bounds)),
  );
}

function overlapsWater(sortie: GeneratedSortie, bounds: Bounds): boolean {
  return (sortie.waterBodies ?? []).some((body) =>
    body.spans.some(
      (span) =>
        span.z < bounds.maxZ &&
        span.z + 1 > bounds.minZ &&
        span.minX < bounds.maxX &&
        span.maxX > bounds.minX,
    ),
  );
}

function nearestRoadSegment(
  point: Point,
  roads: CapturedRoadNetwork,
): Readonly<{ start: Point; end: Point }> | undefined {
  return roads
    .flatMap((road) =>
      road.slice(1).map((end, index) => ({
        start: road[index]!,
        end,
        distance: distanceToSegment(point, road[index]!, end),
      })),
    )
    .sort(
      (left, right) =>
        left.distance - right.distance || left.start.z - right.start.z || left.start.x - right.start.x,
    )[0];
}

function segmentsFromPaths(paths: CapturedRoadNetwork, halfWidth: number): readonly Segment[] {
  return paths.flatMap((path) => segmentsFromPath(path, halfWidth, false));
}

function segmentsFromPath(path: readonly Point[], halfWidth: number, closed: boolean): readonly Segment[] {
  if (path.length < 2) return [];
  const segments = path.slice(1).map((end, index) => ({ start: path[index]!, end, halfWidth }));
  if (closed) segments.push({ start: path.at(-1)!, end: path[0]!, halfWidth });
  return segments;
}

function structureBounds(sortie: GeneratedSortie, structure: StructureDefinition): Bounds {
  const first = structure.cells[0];
  if (!first) throw new RangeError(`Checkpoint reservation structure ${structure.id} is empty.`);
  let minX = first.x,
    maxX = first.x,
    minZ = first.z,
    maxZ = first.z;
  for (const cell of structure.cells.slice(1)) {
    minX = Math.min(minX, cell.x);
    maxX = Math.max(maxX, cell.x);
    minZ = Math.min(minZ, cell.z);
    maxZ = Math.max(maxZ, cell.z);
  }
  return {
    minX: minX * sortie.world.voxelSize,
    maxX: (maxX + 1) * sortie.world.voxelSize,
    minZ: minZ * sortie.world.voxelSize,
    maxZ: (maxZ + 1) * sortie.world.voxelSize,
  };
}

function acceptedCellCount(plans: readonly PlannedModule[]): number {
  return plans.reduce((total, { definition }) => total + definition.cells.length, 0);
}

function add(point: Point, tangent: Point, along: number, normal: Point, across: number): Point {
  return {
    x: point.x + tangent.x * along + normal.x * across,
    z: point.z + tangent.z * along + normal.z * across,
  };
}

function align(value: number, voxelSize: number): number {
  return Math.round(value / voxelSize) * voxelSize;
}

function expand(bounds: Bounds, amount: number): Bounds {
  return {
    minX: bounds.minX - amount,
    maxX: bounds.maxX + amount,
    minZ: bounds.minZ - amount,
    maxZ: bounds.maxZ + amount,
  };
}

function overlaps(left: Bounds, right: Bounds): boolean {
  return left.minX < right.maxX && left.maxX > right.minX && left.minZ < right.maxZ && left.maxZ > right.minZ;
}

function overlapsCircle(bounds: Bounds, position: Point, radius: number): boolean {
  const closestX = Math.max(bounds.minX, Math.min(position.x, bounds.maxX));
  const closestZ = Math.max(bounds.minZ, Math.min(position.z, bounds.maxZ));
  return Math.hypot(position.x - closestX, position.z - closestZ) < radius;
}

function segmentIntersectsBounds(start: Point, end: Point, bounds: Bounds): boolean {
  let minimum = 0,
    maximum = 1;
  const dx = end.x - start.x,
    dz = end.z - start.z;
  for (const [origin, delta, lower, upper] of [
    [start.x, dx, bounds.minX, bounds.maxX],
    [start.z, dz, bounds.minZ, bounds.maxZ],
  ] as const) {
    if (delta === 0) {
      if (origin > lower && origin < upper) continue;
      return false;
    }
    const first = (lower - origin) / delta,
      second = (upper - origin) / delta;
    minimum = Math.max(minimum, Math.min(first, second));
    maximum = Math.min(maximum, Math.max(first, second));
    if (minimum >= maximum) return false;
  }
  return minimum < maximum;
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x,
    dz = end.z - start.z;
  const denominator = dx * dx + dz * dz;
  if (denominator === 0) return Math.hypot(point.x - start.x, point.z - start.z);
  const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / denominator));
  return Math.hypot(point.x - (start.x + dx * ratio), point.z - (start.z + dz * ratio));
}

function compareCoordinates(left: Readonly<VoxelCoordinate>, right: Readonly<VoxelCoordinate>): number {
  return left.x - right.x || left.y - right.y || left.z - right.z;
}

function coordinateKey({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}

function withinWorld(sortie: GeneratedSortie, { x, y, z }: Readonly<VoxelCoordinate>): boolean {
  return (
    x >= 0 &&
    y >= 0 &&
    z >= 0 &&
    x < sortie.world.dimensions.x &&
    y < sortie.world.dimensions.y &&
    z < sortie.world.dimensions.z
  );
}
