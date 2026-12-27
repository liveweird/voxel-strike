import type { MissionObjective, StableId, WorldVector3 } from '@voxel-strike/contracts';
import type { VoxelEdit } from '@voxel-strike/voxels';

import { INSTALLATION_ASPHALT } from './installation-modules.js';
import { coordinateNoise } from './random.js';
import { captureRoadNetwork, type CapturedRoadNetwork } from './road-convoys.js';
import type { GeneratedInstallation, GeneratedSortie } from './types.js';

const LARGE_INPUT_GENERATOR_VERSION = '1.58.0';
const EXPANDED_INPUT_GENERATOR_VERSION = '1.53.0';
const EXPANDED_EXTRA_FINE_INPUT_GENERATOR_VERSION = '1.54.0';
const EXPANDED_FOREST_INPUT_GENERATOR_VERSION = '1.55.0';
const EXPANDED_FOREST_EXTRA_FINE_INPUT_GENERATOR_VERSION = '1.56.0';
const CORE_HALF_WIDTH = 4.5;
const ROTOR_HALF_WIDTH = 6.5;
const LANDMARK_RADIUS = 9.25;
const NEIGHBORHOOD_EXTENSION = 32;
const CANDIDATE_SPACING = 4;
const MAXIMUM_CANDIDATES_PER_SITE = 512;
const MAXIMUM_SITES = 2;
const FINE_MAXIMUM_CHANGED_CELLS = 4_096;
const MAXIMUM_FILL_HEIGHT = 2;
const ROAD_HALF_WIDTH = 3.5;
const SPAWN_CLEARANCE = 50;
const EXPLOSIVE_BLAST_RADIUS = 6.5;
const CANDIDATE_SALT = 0x4850_4144;
const BASE_PAD_MATERIAL = 3;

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

interface Site {
  readonly objective: Extract<MissionObjective, { type: 'rescue' | 'retrieve' }>;
  readonly installation: GeneratedInstallation;
}

interface PadPlan {
  readonly objectiveId: StableId;
  readonly position: Readonly<WorldVector3>;
  readonly bounds: Bounds;
  readonly edits: readonly VoxelEdit[];
}

interface ReservationIndex {
  readonly structures: readonly Bounds[];
  readonly actorSquares: readonly Bounds[];
  readonly circles: readonly Circle[];
  readonly paths: readonly Segment[];
  readonly waterRows: ReadonlyMap<number, readonly Readonly<{ minX: number; maxX: number }>[]>;
}

/**
 * Widens supported Fine installation interactions into square, terrain-authored hover pads.
 * A site is independently omitted when no bounded candidate satisfies every gameplay reservation.
 */
export function addWideInstallationHoverPads(
  sortie: GeneratedSortie,
  roads: CapturedRoadNetwork,
): GeneratedSortie {
  const sites = eligibleSites(sortie);
  if (!sites) return sortie;

  const reservations = createReservationIndex(sortie, roads);
  const plans: PadPlan[] = [];
  let changedCellCount = 0;
  const maximumChangedCells = FINE_MAXIMUM_CHANGED_CELLS * Math.round((0.5 / sortie.world.voxelSize) ** 3);
  for (const site of sites) {
    const otherPickups = sites
      .filter(({ objective }) => objective.id !== site.objective.id)
      .map(({ objective }) => ({ position: objective.pickupPosition, radius: LANDMARK_RADIUS }));
    const plan = planSite(sortie, site, reservations, [...plans.map(({ bounds }) => bounds)], otherPickups);
    if (!plan || changedCellCount + plan.edits.length > maximumChangedCells) continue;
    plans.push(plan);
    changedCellCount += plan.edits.length;
  }
  if (plans.length === 0) return sortie;

  sortie.world.applyEdits(plans.flatMap(({ edits }) => edits));
  const byObjective = new Map(plans.map((plan) => [plan.objectiveId, plan]));
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      objectives: sortie.mission.objectives.map((objective) => {
        const plan = byObjective.get(objective.id);
        return plan && objective.type !== 'destroy'
          ? { ...objective, pickupPosition: plan.position }
          : objective;
      }) as GeneratedSortie['mission']['objectives'],
    },
    landmarks: sortie.landmarks.map((landmark) => {
      const plan = landmark.objectiveId ? byObjective.get(landmark.objectiveId) : undefined;
      return plan ? { ...landmark, position: plan.position, radius: LANDMARK_RADIUS } : landmark;
    }),
  };
}

function eligibleSites(sortie: GeneratedSortie): readonly Site[] | undefined {
  if (
    sortie.mission.source.type !== 'seeded' ||
    sortie.mission.worldSize.y !== 32 ||
    !isSupportedInputProfile(sortie)
  ) {
    return undefined;
  }
  const installations = sortie.installations;
  if (!installations || installations.length !== 2) return undefined;
  const objectives = sortie.mission.objectives.filter(
    (objective): objective is Extract<MissionObjective, { type: 'rescue' | 'retrieve' }> =>
      objective.type === 'rescue' || objective.type === 'retrieve',
  );
  if (objectives.length === 0 || objectives.length > MAXIMUM_SITES) return undefined;

  const sites: Site[] = [];
  const used = new Set<StableId>();
  for (const objective of objectives) {
    const landmark = sortie.landmarks.find(({ objectiveId }) => objectiveId === objective.id);
    if (!landmark || !samePosition(landmark.position, objective.pickupPosition)) return undefined;
    const installation = installations
      .filter(({ id }) => !used.has(id))
      .sort(
        (left, right) =>
          squaredDistance(objective.pickupPosition, left.position) -
            squaredDistance(objective.pickupPosition, right.position) || left.id.localeCompare(right.id),
      )[0];
    if (!installation) return undefined;
    used.add(installation.id);
    sites.push({ objective, installation });
  }
  return sites;
}

function isSupportedInputProfile(sortie: GeneratedSortie): boolean {
  if (sortie.mission.source.type !== 'seeded') return false;
  const version = sortie.mission.source.generatorVersion;
  const profile =
    version === LARGE_INPUT_GENERATOR_VERSION
      ? { biome: 'desert', physicalSize: 512, voxelSize: 0.5 }
      : version === EXPANDED_INPUT_GENERATOR_VERSION
        ? { biome: 'desert', physicalSize: 256, voxelSize: 0.5 }
        : version === EXPANDED_EXTRA_FINE_INPUT_GENERATOR_VERSION
          ? { biome: 'desert', physicalSize: 256, voxelSize: 0.25 }
          : version === EXPANDED_FOREST_INPUT_GENERATOR_VERSION
            ? { biome: 'forest', physicalSize: 256, voxelSize: 0.5 }
            : version === EXPANDED_FOREST_EXTRA_FINE_INPUT_GENERATOR_VERSION
              ? { biome: 'forest', physicalSize: 256, voxelSize: 0.25 }
              : undefined;
  return (
    profile !== undefined &&
    sortie.mission.biome === profile.biome &&
    sortie.world.voxelSize === profile.voxelSize &&
    sortie.mission.worldSize.x === profile.physicalSize &&
    sortie.mission.worldSize.z === profile.physicalSize &&
    sortie.world.dimensions.x === profile.physicalSize / sortie.world.voxelSize &&
    sortie.world.dimensions.y === sortie.mission.worldSize.y / sortie.world.voxelSize &&
    sortie.world.dimensions.z === profile.physicalSize / sortie.world.voxelSize
  );
}

function planSite(
  sortie: GeneratedSortie,
  site: Site,
  reservations: ReservationIndex,
  accepted: readonly Bounds[],
  otherPickups: readonly Circle[],
): PadPlan | undefined {
  for (const candidate of candidates(sortie, site)) {
    const bounds = square(candidate, ROTOR_HALF_WIDTH);
    if (
      conflicts(sortie, bounds, reservations, accepted, otherPickups) ||
      !alignedToVoxel(candidate.x, sortie.world.voxelSize) ||
      !alignedToVoxel(candidate.z, sortie.world.voxelSize)
    ) {
      continue;
    }
    const planned = terrainPlan(sortie, site.installation, candidate, bounds);
    if (!planned) continue;
    return {
      objectiveId: site.objective.id,
      position: { x: candidate.x, y: planned.surfaceY, z: candidate.z },
      bounds,
      edits: planned.edits,
    };
  }
  return undefined;
}

function candidates(sortie: GeneratedSortie, site: Site): readonly Point[] {
  const old = { x: site.objective.pickupPosition.x, z: site.objective.pickupPosition.z };
  const domain = {
    minX: site.installation.bounds.minX - NEIGHBORHOOD_EXTENSION + ROTOR_HALF_WIDTH,
    maxX: site.installation.bounds.maxX + NEIGHBORHOOD_EXTENSION - ROTOR_HALF_WIDTH,
    minZ: site.installation.bounds.minZ - NEIGHBORHOOD_EXTENSION + ROTOR_HALF_WIDTH,
    maxZ: site.installation.bounds.maxZ + NEIGHBORHOOD_EXTENSION - ROTOR_HALF_WIDTH,
  };
  const points: Point[] = [];
  const scale = 1 / sortie.world.voxelSize;
  const startX = Math.ceil(domain.minX * scale) / scale;
  const startZ = Math.ceil(domain.minZ * scale) / scale;
  for (let z = startZ; z <= domain.maxZ; z += CANDIDATE_SPACING)
    for (let x = startX; x <= domain.maxX; x += CANDIDATE_SPACING) points.push({ x, z });
  points.sort((left, right) => {
    const displacement = squaredDistance(left, old) - squaredDistance(right, old);
    if (displacement !== 0) return displacement;
    const leftRank = coordinateNoise(sortie.mission.seed ^ CANDIDATE_SALT, left.x * scale, left.z * scale);
    const rightRank = coordinateNoise(sortie.mission.seed ^ CANDIDATE_SALT, right.x * scale, right.z * scale);
    return leftRank - rightRank || left.z - right.z || left.x - right.x;
  });
  return [old, ...points.filter((point) => point.x !== old.x || point.z !== old.z)].slice(
    0,
    MAXIMUM_CANDIDATES_PER_SITE,
  );
}

function terrainPlan(
  sortie: GeneratedSortie,
  installation: GeneratedInstallation,
  center: Point,
  envelope: Bounds,
): Readonly<{ surfaceY: number; edits: readonly VoxelEdit[] }> | undefined {
  const scale = 1 / sortie.world.voxelSize;
  const envelopeCells = cellBounds(envelope, scale);
  let targetHeight = 0;
  for (let z = envelopeCells.minZ; z < envelopeCells.maxZ; z += 1)
    for (let x = envelopeCells.minX; x < envelopeCells.maxX; x += 1) {
      const height = sortie.world.getColumnSurfaceHeight(x, z);
      if (height === undefined) return undefined;
      targetHeight = Math.max(targetHeight, height);
    }
  if (targetHeight <= 0 || targetHeight >= sortie.world.dimensions.y) return undefined;

  const core = cellBounds(square(center, CORE_HALF_WIDTH), scale);
  const materialId = installation.kind === 'airfield' ? INSTALLATION_ASPHALT : BASE_PAD_MATERIAL;
  if (!sortie.world.getMaterial(materialId)?.solid) return undefined;
  const edits: VoxelEdit[] = [];
  for (let z = core.minZ; z < core.maxZ; z += 1)
    for (let x = core.minX; x < core.maxX; x += 1) {
      const surface = sortie.world.getColumnSurfaceHeight(x, z);
      if (
        surface === undefined ||
        surface > targetHeight ||
        (targetHeight - surface) * sortie.world.voxelSize > MAXIMUM_FILL_HEIGHT
      ) {
        return undefined;
      }
      for (let y = surface; y < targetHeight; y += 1) {
        if (sortie.world.getVoxel(x, y, z) !== 0) return undefined;
        edits.push({ coordinate: { x, y, z }, materialId });
      }
      if (sortie.world.getVoxel(x, targetHeight - 1, z) !== materialId) {
        edits.push({ coordinate: { x, y: targetHeight - 1, z }, materialId });
      }
    }
  return { surfaceY: targetHeight * sortie.world.voxelSize, edits };
}

function createReservationIndex(sortie: GeneratedSortie, roads: CapturedRoadNetwork): ReservationIndex {
  const structures = sortie.structures.flatMap((structure) => {
    const first = structure.cells[0];
    if (!first) return [];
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
    return [
      {
        minX: minX * sortie.world.voxelSize,
        maxX: (maxX + 1) * sortie.world.voxelSize,
        minZ: minZ * sortie.world.voxelSize,
        maxZ: (maxZ + 1) * sortie.world.voxelSize,
      },
    ];
  });
  const actorSquares = (sortie.combat.threats ?? []).map(({ position, groundFootprintRadius, radius }) =>
    square(position, groundFootprintRadius ?? radius),
  );
  const circles: Circle[] = [
    ...(sortie.combat.supplies ?? []).map(({ position, radius }) => ({ position, radius })),
    ...(sortie.combat.explosives ?? []).map(({ position }) => ({
      position,
      radius: EXPLOSIVE_BLAST_RADIUS,
    })),
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'spawn' || kind === 'extraction')
      .map(({ position }) => ({ position, radius: SPAWN_CLEARANCE })),
  ];
  const paths: Segment[] = [
    ...segmentsFromPaths(roads, ROAD_HALF_WIDTH, false),
    ...(sortie.combat.roadRoutes ?? []).flatMap((route) =>
      segmentsFromPath(route.waypoints, route.footprintRadius, false),
    ),
  ];
  for (const threat of sortie.combat.threats ?? []) {
    if (threat.patrol)
      paths.push(
        ...segmentsFromPath(threat.patrol.waypoints, threat.groundFootprintRadius ?? threat.radius, true),
      );
    if (threat.aerial) paths.push(...segmentsFromPath(threat.aerial.waypoints, threat.radius, true));
  }
  const response = sortie.combat.airfieldResponse;
  if (response) {
    circles.push({ position: response.launchPad.position, radius: response.launchPad.radius });
    const aircraft = sortie.combat.threats?.find(({ id }) => id === response.aircraftId);
    if (aircraft?.aerial) paths.push(...segmentsFromPath(aircraft.aerial.waypoints, aircraft.radius, true));
  }
  const waterRows = new Map<number, Readonly<{ minX: number; maxX: number }>[]>();
  for (const body of sortie.waterBodies ?? [])
    for (const span of body.spans) {
      const row = waterRows.get(span.z) ?? [];
      row.push({ minX: span.minX, maxX: span.maxX });
      waterRows.set(span.z, row);
    }
  return { structures, actorSquares, circles, paths, waterRows };
}

/** Prepares one reusable final-sortie reservation check for bounded candidate searches. */
export function createFinalizedSortieReservationCheck(
  sortie: GeneratedSortie,
): (bounds: Readonly<Bounds>) => boolean {
  const objectivePads = sortie.landmarks
    .filter(({ kind }) => kind === 'objective')
    .map(({ position, radius }) => ({ position, radius: Math.min(radius, ROTOR_HALF_WIDTH) }));
  const reservations = createReservationIndex(sortie, captureRoadNetwork(sortie));
  return (bounds) => conflicts(sortie, bounds, reservations, [], objectivePads);
}

function conflicts(
  sortie: GeneratedSortie,
  bounds: Bounds,
  reservations: ReservationIndex,
  accepted: readonly Bounds[],
  otherPickups: readonly Circle[],
): boolean {
  if (
    bounds.minX < 0 ||
    bounds.minZ < 0 ||
    bounds.maxX > sortie.mission.worldSize.x ||
    bounds.maxZ > sortie.mission.worldSize.z
  ) {
    return true;
  }
  if (
    [...reservations.structures, ...reservations.actorSquares, ...accepted].some((item) =>
      overlaps(bounds, item),
    )
  )
    return true;
  if ([...reservations.circles, ...otherPickups].some((circle) => overlapsCircle(bounds, circle)))
    return true;
  if (
    reservations.paths.some((segment) =>
      segmentIntersectsBounds(segment.start, segment.end, expand(bounds, segment.halfWidth)),
    )
  ) {
    return true;
  }
  for (let z = Math.floor(bounds.minZ); z < Math.ceil(bounds.maxZ); z += 1) {
    if (
      (reservations.waterRows.get(z) ?? []).some((span) => span.minX < bounds.maxX && span.maxX > bounds.minX)
    ) {
      return true;
    }
  }
  return false;
}

function cellBounds(bounds: Bounds, scale: number) {
  return {
    minX: Math.round(bounds.minX * scale),
    maxX: Math.round(bounds.maxX * scale),
    minZ: Math.round(bounds.minZ * scale),
    maxZ: Math.round(bounds.maxZ * scale),
  };
}

function segmentsFromPaths(paths: CapturedRoadNetwork, halfWidth: number, closed: boolean): Segment[] {
  return paths.flatMap((path) => segmentsFromPath(path, halfWidth, closed));
}

function segmentsFromPath(path: readonly Point[], halfWidth: number, closed: boolean): Segment[] {
  if (path.length < 2) return [];
  const segments = path.slice(1).map((end, index) => ({ start: path[index]!, end, halfWidth }));
  if (closed) segments.push({ start: path.at(-1)!, end: path[0]!, halfWidth });
  return segments;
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

function square(position: Point, halfWidth: number): Bounds {
  return {
    minX: position.x - halfWidth,
    maxX: position.x + halfWidth,
    minZ: position.z - halfWidth,
    maxZ: position.z + halfWidth,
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

function alignedToVoxel(value: number, voxelSize: number): boolean {
  return Math.abs(value / voxelSize - Math.round(value / voxelSize)) < 1e-8;
}

function squaredDistance(left: Point, right: Point): number {
  return (left.x - right.x) ** 2 + (left.z - right.z) ** 2;
}

function samePosition(left: Readonly<WorldVector3>, right: Readonly<WorldVector3>): boolean {
  return left.x === right.x && left.y === right.y && left.z === right.z;
}
