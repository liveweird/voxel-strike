import type { WorldVector3 } from '@voxel-strike/contracts';
import type { RoadConvoyRouteDefinition, ThreatDefinition } from '@voxel-strike/simulation';

import { coordinateNoise } from './random.js';
import type { GeneratedSortie, GroundEquipmentId } from './types.js';

const ENCOUNTER_SALT = 0x7a11_57e0;
const WORLD_MIDPOINT = 256;
const MAX_CANDIDATES_PER_SECTOR = 256;
const PAIR_SPACINGS = [3, 4, 5, 6] as const;
const ACTOR_CLEARANCE = 1;
const PLAYER_PAD_CLEARANCE = 50;
const EXPLOSIVE_BLAST_RADIUS = 6.5;

type Sector = 'north' | 'south';

interface ActorPlan {
  readonly position: Readonly<WorldVector3>;
  readonly radius: number;
  readonly footprintRadius: number;
}

interface PairCandidate {
  readonly truck: ActorPlan;
  readonly manpad: ActorPlan;
  readonly rank: number;
}

interface ReservedCircle {
  readonly position: Readonly<{ x: number; z: number }>;
  readonly radius: number;
}

/**
 * Adds at most one atomic roadside truck/MANPAD garrison in each half of a Large battlefield.
 * Candidate search is finite and read-only: infeasible sectors are omitted without editing terrain.
 */
export function addLargeBattlefieldEncounters(sortie: GeneratedSortie): GeneratedSortie {
  const selected: Array<{ sector: Sector; pair: PairCandidate }> = [];
  const reserved = actorReservations(sortie);
  for (const sector of ['north', 'south'] as const) {
    const pair = collectCandidates(sortie, sector, reserved).at(0);
    if (!pair) continue;
    selected.push({ sector, pair });
    reserved.push(
      { position: pair.truck.position, radius: squareCircumradius(pair.truck.footprintRadius) },
      { position: pair.manpad.position, radius: squareCircumradius(pair.manpad.footprintRadius) },
    );
  }
  if (selected.length === 0) return sortie;

  const threats: ThreatDefinition[] = [];
  const equipment: Record<string, GroundEquipmentId> = { ...sortie.equipment };
  for (const { sector, pair } of selected) {
    const truckId = `large-checkpoint-${sector}-truck`;
    const manpadId = `large-checkpoint-${sector}-manpad`;
    const manpadEquipment: Extract<GroundEquipmentId, 'igla' | 'strela'> =
      coordinateNoise(sortie.mission.seed ^ ENCOUNTER_SALT, sector === 'north' ? 0 : 1, 0) < 0.5
        ? 'igla'
        : 'strela';
    threats.push(
      {
        id: truckId,
        position: pair.truck.position,
        radius: pair.truck.radius,
        armor: 45,
        protectionClass: 'unarmored',
        groundFootprintRadius: pair.truck.footprintRadius,
        hostileWeapon: 'machine-gun',
      },
      {
        id: manpadId,
        position: pair.manpad.position,
        radius: pair.manpad.radius,
        armor: 36,
        protectionClass: 'unarmored',
        groundFootprintRadius: pair.manpad.footprintRadius,
        attackProfile: 'infantry',
        hostileWeapon: 'manpad',
      },
    );
    equipment[truckId] = 'uaz-469';
    equipment[manpadId] = manpadEquipment;
  }

  return {
    ...sortie,
    combat: { ...sortie.combat, threats: [...(sortie.combat.threats ?? []), ...threats] },
    equipment: Object.freeze(equipment),
    landmarks: [
      ...sortie.landmarks,
      ...threats.map(({ id, position, radius }) => ({ id, kind: 'threat' as const, position, radius })),
    ],
  };
}

function collectCandidates(
  sortie: GeneratedSortie,
  sector: Sector,
  reserved: readonly ReservedCircle[],
): readonly PairCandidate[] {
  const candidates: PairCandidate[] = [];
  let inspected = 0;
  const installations = (sortie.installations ?? []).filter(({ position }) =>
    sector === 'north' ? position.z < WORLD_MIDPOINT : position.z >= WORLD_MIDPOINT,
  );
  for (const installation of installations) {
    const road = installation.accessRoad;
    for (let index = 0; index < road.length; index += 1) {
      for (const spacing of PAIR_SPACINGS) {
        if (index + spacing >= road.length || inspected + 2 > MAX_CANDIDATES_PER_SECTOR) continue;
        inspected += 2;
        const first = road[index]!;
        const second = road[index + spacing]!;
        if (Math.hypot(second.x - first.x, second.z - first.z) < 3) continue;
        for (const [truckPoint, manpadPoint] of [
          [first, second],
          [second, first],
        ] as const) {
          const truck = actorPlan(sortie, truckPoint, 1, 1.25);
          const manpad = actorPlan(sortie, manpadPoint, 0.55, 0.6);
          if (!truck || !manpad) continue;
          if (!insideSector(truck, sector) || !insideSector(manpad, sector)) continue;
          if (
            !clearOfReservations(truck, [
              { position: manpad.position, radius: squareCircumradius(manpad.footprintRadius) },
            ])
          )
            continue;
          if (!outsideInstallations(sortie, truck) || !outsideInstallations(sortie, manpad)) continue;
          if (!clearOfReservations(truck, reserved) || !clearOfReservations(manpad, reserved)) continue;
          if (!clearOfStructures(sortie, truck) || !clearOfStructures(sortie, manpad)) continue;
          if (
            !clearOfConvoy(sortie.combat.roadRoutes ?? [], truck) ||
            !clearOfConvoy(sortie.combat.roadRoutes ?? [], manpad)
          ) {
            continue;
          }
          candidates.push({
            truck,
            manpad,
            rank: coordinateNoise(
              sortie.mission.seed ^ ENCOUNTER_SALT,
              Math.floor(first.x),
              Math.floor(first.z),
            ),
          });
        }
      }
      if (inspected >= MAX_CANDIDATES_PER_SECTOR) break;
    }
  }
  return candidates.sort(
    (left, right) =>
      left.rank - right.rank ||
      left.truck.position.z - right.truck.position.z ||
      left.truck.position.x - right.truck.position.x,
  );
}

function actorPlan(
  sortie: GeneratedSortie,
  point: Readonly<{ x: number; z: number }>,
  radius: number,
  footprintRadius: number,
): ActorPlan | undefined {
  const scale = 1 / sortie.world.voxelSize;
  const centerX = Math.floor(point.x * scale);
  const centerZ = Math.floor(point.z * scale);
  const groundCellY = sortie.world.getColumnSurfaceHeight(centerX, centerZ);
  if (groundCellY === undefined) return undefined;
  const groundY = groundCellY / scale;
  const minimumX = Math.floor((point.x - footprintRadius) * scale);
  const maximumX = Math.ceil((point.x + footprintRadius) * scale);
  const minimumZ = Math.floor((point.z - footprintRadius) * scale);
  const maximumZ = Math.ceil((point.z + footprintRadius) * scale);
  if (
    minimumX < 0 ||
    maximumX > sortie.world.dimensions.x ||
    minimumZ < 0 ||
    maximumZ > sortie.world.dimensions.z
  )
    return undefined;
  const topY = Math.ceil((groundY + radius * 2) * scale);
  let sampled = false;
  for (let z = minimumZ; z < maximumZ; z += 1) {
    for (let x = minimumX; x < maximumX; x += 1) {
      const sampleX = (x + 0.5) / scale;
      const sampleZ = (z + 0.5) / scale;
      sampled = true;
      if (sortie.world.getColumnSurfaceHeight(x, z) !== groundCellY) return undefined;
      if (!sortie.world.isSolidMaterial(sortie.world.getVoxel(x, groundCellY - 1, z))) return undefined;
      if (waterAt(sortie, sampleX, sampleZ)) return undefined;
      for (let y = groundCellY; y < topY; y += 1) if (sortie.world.getVoxel(x, y, z) !== 0) return undefined;
    }
  }
  return sampled
    ? { position: { x: point.x, y: groundY + radius, z: point.z }, radius, footprintRadius }
    : undefined;
}

function actorReservations(sortie: GeneratedSortie): ReservedCircle[] {
  return [
    ...(sortie.combat.threats ?? []).map(({ position, radius, groundFootprintRadius }) => ({
      position,
      radius: groundFootprintRadius === undefined ? radius : squareCircumradius(groundFootprintRadius),
    })),
    ...(sortie.combat.supplies ?? []).map(({ position, radius }) => ({ position, radius })),
    ...(sortie.combat.explosives ?? []).map(({ position }) => ({
      position,
      radius: EXPLOSIVE_BLAST_RADIUS,
    })),
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'objective')
      .map(({ position, radius }) => ({ position, radius })),
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'spawn' || kind === 'extraction')
      .map(({ position }) => ({ position, radius: PLAYER_PAD_CLEARANCE })),
  ];
}

function clearOfReservations(actor: ActorPlan, reserved: readonly ReservedCircle[]): boolean {
  return reserved.every(
    ({ position, radius }) =>
      Math.hypot(actor.position.x - position.x, actor.position.z - position.z) >=
      squareCircumradius(actor.footprintRadius) + radius + ACTOR_CLEARANCE,
  );
}

function insideSector(actor: ActorPlan, sector: Sector): boolean {
  return sector === 'north'
    ? actor.position.z + actor.footprintRadius <= WORLD_MIDPOINT
    : actor.position.z - actor.footprintRadius >= WORLD_MIDPOINT;
}

function outsideInstallations(sortie: GeneratedSortie, actor: ActorPlan): boolean {
  return (sortie.installations ?? []).every(
    ({ bounds }) =>
      actor.position.x + actor.footprintRadius <= bounds.minX ||
      actor.position.x - actor.footprintRadius >= bounds.maxX ||
      actor.position.z + actor.footprintRadius <= bounds.minZ ||
      actor.position.z - actor.footprintRadius >= bounds.maxZ,
  );
}

function clearOfStructures(sortie: GeneratedSortie, actor: ActorPlan): boolean {
  const size = sortie.world.voxelSize;
  const minimumX = actor.position.x - actor.footprintRadius;
  const maximumX = actor.position.x + actor.footprintRadius;
  const minimumZ = actor.position.z - actor.footprintRadius;
  const maximumZ = actor.position.z + actor.footprintRadius;
  return sortie.structures.every(({ cells }) =>
    cells.every(
      ({ x, z }) =>
        (x + 1) * size <= minimumX ||
        x * size >= maximumX ||
        (z + 1) * size <= minimumZ ||
        z * size >= maximumZ,
    ),
  );
}

function clearOfConvoy(routes: readonly RoadConvoyRouteDefinition[], actor: ActorPlan): boolean {
  return routes.every((route) =>
    route.waypoints.slice(1).every((end, index) => {
      const start = route.waypoints[index]!;
      return (
        distanceToSegment(actor.position, start, end) >=
        squareCircumradius(actor.footprintRadius) +
          squareCircumradius(route.footprintRadius) +
          ACTOR_CLEARANCE
      );
    }),
  );
}

function squareCircumradius(halfExtent: number): number {
  return halfExtent * Math.SQRT2;
}

function waterAt(sortie: GeneratedSortie, x: number, z: number): boolean {
  return (sortie.waterBodies ?? []).some(({ spans }) =>
    spans.some((span) => z >= span.z && z < span.z + 1 && x >= span.minX && x < span.maxX),
  );
}

function distanceToSegment(
  point: Readonly<{ x: number; z: number }>,
  start: Readonly<{ x: number; z: number }>,
  end: Readonly<{ x: number; z: number }>,
): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const squared = dx * dx + dz * dz;
  const ratio =
    squared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / squared));
  return Math.hypot(point.x - start.x - dx * ratio, point.z - start.z - dz * ratio);
}
