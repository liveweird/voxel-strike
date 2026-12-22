import type { MissionDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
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
import type { GeneratedInstallation, GeneratedSortie } from './types.js';

const INPUT_GENERATOR_VERSION = '1.59.0';
const SITE_ID = 'large-missile-site';
const RADAR_ID = 'large-missile-site-radar';
const SAM_ID = 'large-missile-site-sam';
const LAUNCHER_ID = 'large-missile-site-launcher';
const OBJECTIVE_ID = 'neutralize-missile-site';
const BARRIER_IDS = ['large-missile-site-barrier-1', 'large-missile-site-barrier-2'] as const;
const PLACEMENT_SALT = 0x5a30_ba77;
const MAXIMUM_CANDIDATES = 512;
const MAXIMUM_ADDED_CELLS = 4_096;
const MAXIMUM_FOOTING_HEIGHT = 1;
const ROAD_HALF_WIDTH = 3.5;
const CLEARANCE = 0.5;
const PATROL_CLEARANCE = 1;
const PLAYER_SAFETY_RADIUS = 60;
const EXPLOSIVE_RADIUS = 7.5;
const OBJECTIVE_RADIUS = 9.25;
const CONCRETE = 3;

interface Point {
  readonly x: number;
  readonly z: number;
}

interface Bounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface Segment {
  readonly start: Point;
  readonly end: Point;
  readonly halfWidth: number;
}

interface Circle {
  readonly position: Point;
  readonly radius: number;
}

interface ModulePlacement {
  readonly id: string;
  readonly kind: Extract<InstallationModuleKind, 'radar' | 'road-barrier'>;
  readonly origin: Point;
  readonly quarterTurns: InstallationQuarterTurns;
  readonly bounds: Bounds;
}

interface ActorPlacement {
  readonly id: typeof SAM_ID | typeof LAUNCHER_ID;
  readonly point: Point;
  readonly radius: 1.65;
  readonly footprintRadius: 1.75;
  readonly armor: 75 | 80;
  readonly attackProfile: 'strategic-defense' | 'passive';
  readonly hostileWeapon?: 'sam';
}

interface Candidate {
  readonly modules: readonly ModulePlacement[];
  readonly actors: readonly ActorPlacement[];
  readonly road: readonly [Point, Point];
  readonly installationCenter: Point;
  readonly rank: number;
}

interface PlannedModule {
  readonly definition: StructureDefinition;
  readonly edits: readonly VoxelEdit[];
  readonly bounds: Bounds;
}

interface PlannedBattery {
  readonly modules: readonly PlannedModule[];
  readonly threats: readonly ThreatDefinition[];
  readonly installation: GeneratedInstallation;
}

interface Reservations {
  readonly structures: readonly Bounds[];
  readonly installations: readonly Bounds[];
  readonly actorSquares: readonly Bounds[];
  readonly circles: readonly Circle[];
  readonly paths: readonly Segment[];
}

/** Adds one atomic roadside strategic battery to the completed Large/Fine battlefield. */
export function addStrategicFieldBattery(
  sortie: GeneratedSortie,
  roads: CapturedRoadNetwork,
): GeneratedSortie {
  if (!eligible(sortie, roads) || hasStableIdConflict(sortie)) return sortie;
  const reservations = createReservations(sortie, roads);
  const planned = candidateVariants(sortie, roads)
    .map((candidate) => planCandidate(sortie, candidate, reservations))
    .find((candidate): candidate is PlannedBattery => candidate !== undefined);
  if (!planned) return sortie;

  const edits = planned.modules.flatMap(({ edits: moduleEdits }) => moduleEdits);
  if (edits.length === 0 || edits.length > MAXIMUM_ADDED_CELLS) return sortie;
  const edited = new Set<string>();
  for (const { coordinate } of edits) {
    const key = coordinateKey(coordinate);
    if (edited.has(key) || sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0) {
      return sortie;
    }
    edited.add(key);
  }

  sortie.world.applyEdits(edits);
  const objective = {
    id: OBJECTIVE_ID,
    type: 'destroy' as const,
    label: 'Neutralize missile site',
    targetIds: [SAM_ID, LAUNCHER_ID] as [typeof SAM_ID, typeof LAUNCHER_ID],
    requiredCount: 2,
  };
  const equipment = Object.freeze({
    ...sortie.equipment,
    [SAM_ID]: 's-300ps' as const,
    [LAUNCHER_ID]: 'scud-b' as const,
  });
  const radar = planned.modules.find(({ definition }) => definition.id === RADAR_ID)!;
  const radarPosition = {
    x: (radar.bounds.minX + radar.bounds.maxX) / 2,
    y: planned.installation.position.y,
    z: (radar.bounds.minZ + radar.bounds.maxZ) / 2,
  };
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      objectives: [...sortie.mission.objectives, objective],
    } as MissionDefinition,
    structures: [...sortie.structures, ...planned.modules.map(({ definition }) => definition)],
    installations: [...(sortie.installations ?? []), planned.installation],
    combat: { ...sortie.combat, threats: [...(sortie.combat.threats ?? []), ...planned.threats] },
    equipment,
    landmarks: [
      ...sortie.landmarks,
      { id: RADAR_ID, kind: 'structure', position: radarPosition, radius: 3 },
      ...planned.threats.map(({ id, position, radius }) => ({
        id,
        kind: 'threat' as const,
        position,
        radius,
      })),
    ],
  };
}

function eligible(sortie: GeneratedSortie, roads: CapturedRoadNetwork): boolean {
  return (
    roads.some((road) => road.length >= 2) &&
    sortie.mission.source.type === 'seeded' &&
    sortie.mission.source.generatorVersion === INPUT_GENERATOR_VERSION &&
    sortie.mission.biome === 'desert' &&
    sortie.mission.worldSize.x === 512 &&
    sortie.mission.worldSize.y === 32 &&
    sortie.mission.worldSize.z === 512 &&
    sortie.world.voxelSize === 0.5 &&
    sortie.world.dimensions.x === 1_024 &&
    sortie.world.dimensions.y === 64 &&
    sortie.world.dimensions.z === 1_024 &&
    (sortie.installations?.length ?? 0) >= 2
  );
}

function hasStableIdConflict(sortie: GeneratedSortie): boolean {
  const ids = new Set([SITE_ID, RADAR_ID, SAM_ID, LAUNCHER_ID, OBJECTIVE_ID, ...BARRIER_IDS]);
  return (
    sortie.structures.some(({ id }) => ids.has(id)) ||
    (sortie.installations ?? []).some(({ id }) => ids.has(id)) ||
    (sortie.combat.threats ?? []).some(({ id }) => ids.has(id)) ||
    sortie.mission.objectives.some(({ id }) => ids.has(id)) ||
    sortie.landmarks.some(({ id }) => ids.has(id)) ||
    Object.keys(sortie.equipment ?? {}).some((id) => ids.has(id))
  );
}

function candidateVariants(sortie: GeneratedSortie, roads: CapturedRoadNetwork): readonly Candidate[] {
  const candidates: Candidate[] = [];
  let inspected = 0;
  outer: for (const road of roads) {
    for (let index = 1; index < road.length; index += 1) {
      const start = road[index - 1]!;
      const end = road[index]!;
      const length = Math.hypot(end.x - start.x, end.z - start.z);
      const sampleCount = Math.max(1, Math.ceil(length / 8));
      for (let sample = 0; sample <= sampleCount; sample += 1) {
        const ratio = sample / sampleCount;
        const anchor = {
          x: start.x + (end.x - start.x) * ratio,
          z: start.z + (end.z - start.z) * ratio,
        };
        for (const shoulder of [12, 16, 20] as const) {
          for (const side of [-1, 1] as const) {
            if (inspected >= MAXIMUM_CANDIDATES) break outer;
            inspected += 1;
            candidates.push(candidate(sortie, anchor, start, end, shoulder, side));
          }
        }
      }
    }
  }
  return candidates.sort(
    (left, right) =>
      left.rank - right.rank ||
      left.installationCenter.z - right.installationCenter.z ||
      left.installationCenter.x - right.installationCenter.x,
  );
}

function candidate(
  sortie: GeneratedSortie,
  anchor: Point,
  roadStart: Point,
  roadEnd: Point,
  shoulder: number,
  side: -1 | 1,
): Candidate {
  const horizontal = Math.abs(roadEnd.x - roadStart.x) >= Math.abs(roadEnd.z - roadStart.z);
  const tangent = horizontal ? { x: 1, z: 0 } : { x: 0, z: 1 };
  const normal = horizontal ? { x: 0, z: side } : { x: -side, z: 0 };
  const rotation: InstallationQuarterTurns = horizontal ? 0 : 1;
  const installationCenter = add(anchor, tangent, 0, normal, shoulder + 6);
  const radar = modulePlacement(sortie, RADAR_ID, 'radar', installationCenter, rotation);
  const barrierOne = modulePlacement(
    sortie,
    BARRIER_IDS[0],
    'road-barrier',
    add(anchor, tangent, -5, normal, shoulder - 4),
    rotation,
  );
  const barrierTwo = modulePlacement(
    sortie,
    BARRIER_IDS[1],
    'road-barrier',
    add(anchor, tangent, 5, normal, shoulder - 4),
    rotation,
  );
  const actors: readonly ActorPlacement[] = [
    {
      id: SAM_ID,
      point: add(anchor, tangent, -5, normal, shoulder),
      radius: 1.65,
      footprintRadius: 1.75,
      armor: 75,
      attackProfile: 'strategic-defense',
      hostileWeapon: 'sam',
    },
    {
      id: LAUNCHER_ID,
      point: add(anchor, tangent, 5, normal, shoulder),
      radius: 1.65,
      footprintRadius: 1.75,
      armor: 80,
      attackProfile: 'passive',
    },
  ];
  return {
    modules: [radar, barrierOne, barrierTwo],
    actors,
    road: [roadStart, roadEnd],
    installationCenter,
    rank: coordinateNoise(
      sortie.mission.seed ^ PLACEMENT_SALT ^ (side < 0 ? 0x9e37 : 0),
      Math.round(anchor.x * 2),
      Math.round(anchor.z * 2 + shoulder),
    ),
  };
}

function modulePlacement(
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

function planCandidate(
  sortie: GeneratedSortie,
  candidate: Candidate,
  reservations: Reservations,
): PlannedBattery | undefined {
  const actorBounds = candidate.actors.map(({ point, footprintRadius }) => square(point, footprintRadius));
  const componentBounds = [...candidate.modules.map(({ bounds }) => bounds), ...actorBounds];
  const bounds = union(componentBounds);
  if (!separated(componentBounds)) return undefined;
  if (reservations.installations.some((reserved) => overlaps(expand(bounds, CLEARANCE), reserved)))
    return undefined;
  if (componentBounds.some((bounds) => conflicts(sortie, bounds, reservations))) return undefined;
  const modules = candidate.modules.map((module) => planSupportedModule(sortie, module));
  if (!modules.every((module): module is PlannedModule => module !== undefined)) return undefined;
  if (modules.reduce((total, module) => total + module.edits.length, 0) > MAXIMUM_ADDED_CELLS) {
    return undefined;
  }
  const threats = candidate.actors.map((actor) => planActor(sortie, actor));
  if (!threats.every((threat): threat is ThreatDefinition => threat !== undefined)) return undefined;

  const surfaceY =
    Math.round(
      Math.min(...threats.map(({ position, radius }) => position.y - radius)) / sortie.world.voxelSize,
    ) * sortie.world.voxelSize;
  const installation: GeneratedInstallation = {
    id: SITE_ID,
    kind: 'base',
    label: 'MISSILE SITE',
    bounds,
    position: {
      x: (bounds.minX + bounds.maxX) / 2,
      y: surfaceY,
      z: (bounds.minZ + bounds.maxZ) / 2,
    },
    structureIds: modules.map(({ definition }) => definition.id),
    accessRoad: candidate.road,
    targetId: RADAR_ID,
  };
  return { modules, threats, installation };
}

function planActor(sortie: GeneratedSortie, actor: ActorPlacement): ThreatDefinition | undefined {
  const scale = 1 / sortie.world.voxelSize;
  const bounds = square(actor.point, actor.footprintRadius);
  const cells = cellBounds(bounds, scale);
  let groundCellY: number | undefined;
  for (let z = cells.minZ; z < cells.maxZ; z += 1)
    for (let x = cells.minX; x < cells.maxX; x += 1) {
      const surface = sortie.world.getColumnSurfaceHeight(x, z);
      if (surface === undefined || (groundCellY !== undefined && surface !== groundCellY)) return undefined;
      groundCellY = surface;
      if (!sortie.world.isSolidMaterial(sortie.world.getVoxel(x, surface - 1, z))) return undefined;
      const sampleX = (x + 0.5) / scale;
      const sampleZ = (z + 0.5) / scale;
      if (waterAt(sortie, sampleX, sampleZ)) return undefined;
    }
  if (groundCellY === undefined) return undefined;
  const top = Math.ceil(groundCellY + actor.radius * 2 * scale);
  for (let z = cells.minZ; z < cells.maxZ; z += 1)
    for (let x = cells.minX; x < cells.maxX; x += 1)
      for (let y = groundCellY; y < top; y += 1) if (sortie.world.getVoxel(x, y, z) !== 0) return undefined;
  return {
    id: actor.id,
    position: {
      x: actor.point.x,
      y: groundCellY * sortie.world.voxelSize + actor.radius,
      z: actor.point.z,
    },
    radius: actor.radius,
    armor: actor.armor,
    protectionClass: 'light',
    groundFootprintRadius: actor.footprintRadius,
    attackProfile: actor.attackProfile,
    ...(actor.hostileWeapon ? { hostileWeapon: actor.hostileWeapon } : {}),
  };
}

function planSupportedModule(sortie: GeneratedSortie, module: ModulePlacement): PlannedModule | undefined {
  const scale = 1 / sortie.world.voxelSize;
  const cells = cellBounds(module.bounds, scale);
  const surfaces: number[] = [];
  for (let z = cells.minZ; z < cells.maxZ; z += 1)
    for (let x = cells.minX; x < cells.maxX; x += 1) {
      const surface = sortie.world.getColumnSurfaceHeight(x, z);
      if (surface === undefined || !sortie.world.isSolidMaterial(sortie.world.getVoxel(x, surface - 1, z))) {
        return undefined;
      }
      surfaces.push(surface);
    }
  const baseY = Math.max(...surfaces);
  if ((baseY - Math.min(...surfaces)) * sortie.world.voxelSize > MAXIMUM_FOOTING_HEIGHT) return undefined;
  const plan = planInstallationModule({
    id: module.id,
    kind: module.kind,
    origin: { x: module.origin.x, y: baseY * sortie.world.voxelSize, z: module.origin.z },
    quarterTurns: module.quarterTurns,
    voxelSize: 0.5,
  });
  if (
    plan.edits.some(
      ({ coordinate }) =>
        !withinWorld(sortie, coordinate) ||
        sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0,
    )
  ) {
    return undefined;
  }
  const footings: VoxelEdit[] = [];
  for (const root of plan.definition.cells.filter(({ y }) => y === baseY)) {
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
  const coordinates = edits.map(({ coordinate }) => coordinate);
  if (new Set(coordinates.map(coordinateKey)).size !== coordinates.length) return undefined;
  return { definition: { id: module.id, cells: coordinates }, edits, bounds: module.bounds };
}

function createReservations(sortie: GeneratedSortie, roads: CapturedRoadNetwork): Reservations {
  const structures = sortie.structures.map((structure) => structureBounds(sortie, structure));
  const installations = (sortie.installations ?? []).map(({ bounds }) => bounds);
  const actorSquares = (sortie.combat.threats ?? []).map(({ position, groundFootprintRadius, radius }) =>
    square(position, (groundFootprintRadius ?? radius) + CLEARANCE),
  );
  const circles: Circle[] = [
    ...(sortie.combat.supplies ?? []).map(({ position, radius }) => ({
      position,
      radius: radius + CLEARANCE,
    })),
    ...(sortie.combat.explosives ?? []).map(({ position }) => ({ position, radius: EXPLOSIVE_RADIUS })),
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'objective')
      .map(({ position, radius }) => ({ position, radius: Math.max(radius, OBJECTIVE_RADIUS) })),
    ...sortie.mission.objectives
      .filter((objective) => objective.type === 'rescue' || objective.type === 'retrieve')
      .map(({ pickupPosition }) => ({ position: pickupPosition, radius: OBJECTIVE_RADIUS })),
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'spawn' || kind === 'extraction')
      .map(({ position }) => ({ position, radius: PLAYER_SAFETY_RADIUS })),
    { position: sortie.mission.spawnPosition, radius: PLAYER_SAFETY_RADIUS },
    { position: sortie.mission.extractionPosition, radius: PLAYER_SAFETY_RADIUS },
  ];
  const paths: Segment[] = [
    ...segmentsFromPaths(roads, ROAD_HALF_WIDTH, false),
    ...(sortie.combat.roadRoutes ?? []).flatMap((route) =>
      segmentsFromPath(route.waypoints, route.footprintRadius + PATROL_CLEARANCE, false),
    ),
  ];
  for (const threat of sortie.combat.threats ?? []) {
    if (threat.patrol)
      paths.push(
        ...segmentsFromPath(
          threat.patrol.waypoints,
          (threat.groundFootprintRadius ?? threat.radius) + PATROL_CLEARANCE,
          true,
        ),
      );
    if (threat.aerial)
      paths.push(...segmentsFromPath(threat.aerial.waypoints, threat.radius + PATROL_CLEARANCE, true));
  }
  if (sortie.combat.airfieldResponse) {
    circles.push({
      position: sortie.combat.airfieldResponse.launchPad.position,
      radius: sortie.combat.airfieldResponse.launchPad.radius + CLEARANCE,
    });
  }
  return { structures, installations, actorSquares, circles, paths };
}

function conflicts(sortie: GeneratedSortie, bounds: Bounds, reservations: Reservations): boolean {
  if (
    bounds.minX < 0 ||
    bounds.minZ < 0 ||
    bounds.maxX > sortie.mission.worldSize.x ||
    bounds.maxZ > sortie.mission.worldSize.z ||
    [...reservations.structures, ...reservations.installations].some((reserved) =>
      overlaps(expand(bounds, CLEARANCE), reserved),
    ) ||
    reservations.actorSquares.some((reserved) => overlaps(bounds, reserved)) ||
    reservations.circles.some((circle) => overlapsCircle(bounds, circle)) ||
    reservations.paths.some((path) =>
      segmentIntersectsBounds(path.start, path.end, expand(bounds, path.halfWidth)),
    )
  ) {
    return true;
  }
  return overlapsWater(sortie, bounds);
}

function separated(bounds: readonly Bounds[]): boolean {
  return bounds.every((item, index) =>
    bounds.slice(index + 1).every((other) => !overlaps(expand(item, CLEARANCE), other)),
  );
}

function structureBounds(sortie: GeneratedSortie, structure: StructureDefinition): Bounds {
  const first = structure.cells[0];
  if (!first) throw new RangeError(`Strategic battery reservation structure ${structure.id} is empty.`);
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

function waterAt(sortie: GeneratedSortie, x: number, z: number): boolean {
  return (sortie.waterBodies ?? []).some((body) =>
    body.spans.some((span) => z >= span.z && z < span.z + 1 && x >= span.minX && x < span.maxX),
  );
}

function segmentsFromPaths(paths: CapturedRoadNetwork, halfWidth: number, closed: boolean): Segment[] {
  return paths.flatMap((path) => segmentsFromPath(path, halfWidth, closed));
}

function segmentsFromPath(path: readonly Point[], halfWidth: number, closed: boolean): Segment[] {
  if (path.length < 2) return [];
  const result = path.slice(1).map((end, index) => ({ start: path[index]!, end, halfWidth }));
  if (closed) result.push({ start: path.at(-1)!, end: path[0]!, halfWidth });
  return result;
}

function segmentIntersectsBounds(start: Point, end: Point, bounds: Bounds): boolean {
  let minimum = 0;
  let maximum = 1;
  for (const [origin, delta, min, max] of [
    [start.x, end.x - start.x, bounds.minX, bounds.maxX],
    [start.z, end.z - start.z, bounds.minZ, bounds.maxZ],
  ] as const) {
    if (Math.abs(delta) < Number.EPSILON) {
      if (origin < min || origin > max) return false;
      continue;
    }
    const first = (min - origin) / delta;
    const second = (max - origin) / delta;
    minimum = Math.max(minimum, Math.min(first, second));
    maximum = Math.min(maximum, Math.max(first, second));
    if (minimum > maximum) return false;
  }
  return true;
}

function union(bounds: readonly Bounds[]): Bounds {
  return {
    minX: Math.min(...bounds.map(({ minX }) => minX)),
    maxX: Math.max(...bounds.map(({ maxX }) => maxX)),
    minZ: Math.min(...bounds.map(({ minZ }) => minZ)),
    maxZ: Math.max(...bounds.map(({ maxZ }) => maxZ)),
  };
}

function square(point: Point, halfWidth: number): Bounds {
  return {
    minX: point.x - halfWidth,
    maxX: point.x + halfWidth,
    minZ: point.z - halfWidth,
    maxZ: point.z + halfWidth,
  };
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

function overlapsCircle(bounds: Bounds, circle: Circle): boolean {
  const x = Math.max(bounds.minX, Math.min(circle.position.x, bounds.maxX));
  const z = Math.max(bounds.minZ, Math.min(circle.position.z, bounds.maxZ));
  return Math.hypot(circle.position.x - x, circle.position.z - z) < circle.radius;
}

function cellBounds(bounds: Bounds, scale: number) {
  return {
    minX: Math.floor(bounds.minX * scale),
    maxX: Math.ceil(bounds.maxX * scale),
    minZ: Math.floor(bounds.minZ * scale),
    maxZ: Math.ceil(bounds.maxZ * scale),
  };
}

function add(anchor: Point, tangent: Point, along: number, normal: Point, across: number): Point {
  return {
    x: anchor.x + tangent.x * along + normal.x * across,
    z: anchor.z + tangent.z * along + normal.z * across,
  };
}

function align(value: number, voxelSize: number): number {
  return Math.round(value / voxelSize) * voxelSize;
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
