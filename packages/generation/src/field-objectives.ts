import type { MissionObjective, StableId, WorldVector3 } from '@voxel-strike/contracts';
import type { ThreatDefinition } from '@voxel-strike/simulation';
import { surfaceHeight } from '@voxel-strike/voxels';

import type { GeneratedSortie, GroundEquipmentId } from './types.js';

const AIRCRAFT_ID = 'helicopter-patrol';
const WINGMAN_ID = 'helicopter-patrol-wingman';
const GROUND_SLOT_IDS = ['turret-north', 'turret-south', 'turret-watch', 'patrol-scout'] as const;
const PERSONNEL = new Set<GroundEquipmentId>(['igla', 'strela', 'mortar-team']);
const SECTOR_RADIUS_PADDING = 5;
const SECTOR_OFFSETS = Object.freeze([
  Object.freeze({ x: 5, z: 0 }),
  Object.freeze({ x: -5, z: 0 }),
  Object.freeze({ x: 0, z: 5 }),
  Object.freeze({ x: 0, z: -5 }),
  Object.freeze({ x: 5, z: 5 }),
  Object.freeze({ x: -5, z: 5 }),
  Object.freeze({ x: 5, z: -5 }),
  Object.freeze({ x: -5, z: -5 }),
  Object.freeze({ x: 8, z: 0 }),
  Object.freeze({ x: 0, z: 8 }),
  Object.freeze({ x: -8, z: 0 }),
  Object.freeze({ x: 0, z: -8 }),
]);

const EQUIPMENT_LABELS: Readonly<Record<GroundEquipmentId, string>> = Object.freeze({
  'uaz-469': 'UAZ-469 patrol truck',
  'btr-80': 'BTR-80 armored carrier',
  igla: 'Igla team',
  strela: 'Strela team',
  'mortar-team': 'mortar team',
  'bmp-2': 'BMP-2 infantry vehicle',
  't-72': 'T-72 tank',
  't-80': 'T-80 tank',
  'zsu-23-4': 'ZSU-23-4 Shilka',
  '2k22-tunguska-m': '2K22 Tunguska',
  '9k33-osa': '9K33 Osa',
  '9k37-buk': '9K37 Buk',
  's-300ps': 'S-300PS launcher',
  'scud-b': 'Scud-B launcher',
  'bm-21-grad': 'BM-21 Grad launcher',
});

/** Adds one deterministic actor-bound objective without changing prior generated content. */
export function addFieldObjective(sortie: GeneratedSortie): GeneratedSortie {
  switch (sortie.mission.seed % 4) {
    case 0:
      return addAircraftObjective(sortie);
    case 1:
      return addGroundObjective(sortie);
    case 2:
      return addConvoyObjective(sortie) ?? addGroundObjective(sortie);
    case 3:
      return addSectorObjective(sortie);
    default:
      throw new Error('Unsigned seed produced an invalid field objective selector.');
  }
}

function addAircraftObjective(sortie: GeneratedSortie): GeneratedSortie {
  const aircraft = sortie.combat.threats?.find(({ id }) => id === AIRCRAFT_ID);
  if (!aircraft?.aerial) throw new Error('Field aircraft objective requires the hostile helicopter patrol.');
  const squadron = (sortie.mission.seed & 4) !== 0;
  const threats = squadron ? [...(sortie.combat.threats ?? []), createWingman(sortie, aircraft)] : undefined;
  const targetIds: [StableId, ...StableId[]] = squadron ? [aircraft.id, WINGMAN_ID] : [aircraft.id];
  const objective: MissionObjective = {
    id: 'field-objective-aircraft',
    type: 'destroy',
    label: squadron ? 'Destroy hostile helicopter squadron' : 'Destroy hostile helicopter',
    targetIds,
    requiredCount: targetIds.length,
  };
  const wingman = threats?.at(-1);
  return withObjective(
    {
      ...sortie,
      ...(threats === undefined
        ? {}
        : {
            combat: { ...sortie.combat, threats },
            landmarks: [
              ...sortie.landmarks,
              {
                id: WINGMAN_ID,
                kind: 'threat' as const,
                position: wingman!.position,
                radius: wingman!.radius,
              },
            ],
          }),
    },
    objective,
    { objectiveId: objective.id, kind: 'aircraft' },
  );
}

function createWingman(sortie: GeneratedSortie, leader: ThreatDefinition): ThreatDefinition {
  const waypoints = leader.aerial?.waypoints;
  if (!waypoints || waypoints.length < 2)
    throw new Error('Field squadron requires a complete patrol circuit.');
  const initial = waypoints[Math.floor(waypoints.length / 2)]!;
  const supports = waypoints.map(({ x, z }) => surfaceHeight(sortie.world, x, z));
  if (supports.some((height) => height === undefined)) {
    throw new Error('Field squadron patrol circuit lacks terrain support.');
  }
  const rotatedWaypoints = [
    ...waypoints.slice(Math.floor(waypoints.length / 2)),
    ...waypoints.slice(0, Math.floor(waypoints.length / 2)),
  ];
  return {
    id: WINGMAN_ID,
    position: { x: initial.x, y: Math.max(...(supports as number[])) + 7, z: initial.z },
    radius: leader.radius,
    armor: Math.min(72, leader.armor),
    protectionClass: 'aircraft',
    hostileWeapon: 'air-to-air-missile',
    aerial: { ...leader.aerial, waypoints: rotatedWaypoints.map(({ x, z }) => ({ x, z })) },
  };
}

function addGroundObjective(sortie: GeneratedSortie): GeneratedSortie {
  const existingTargets = new Set(
    sortie.mission.objectives.flatMap((objective) =>
      objective.type === 'destroy' ? objective.targetIds : [],
    ),
  );
  const candidates = GROUND_SLOT_IDS.flatMap((id) => {
    const threat = sortie.combat.threats?.find((candidate) => candidate.id === id);
    const equipment = sortie.equipment?.[id];
    return threat && equipment && !PERSONNEL.has(equipment) && !existingTargets.has(threat.id)
      ? [{ threat, equipment }]
      : [];
  });
  const selected = candidates[(sortie.mission.seed >>> 2) % candidates.length];
  if (!selected) throw new Error('Field ground objective requires a named ground actor.');
  const targetIds: [StableId] = [selected.threat.id];
  const objective: MissionObjective = {
    id: 'field-objective-ground',
    type: 'destroy',
    label: `Destroy ${EQUIPMENT_LABELS[selected.equipment]}`,
    targetIds,
    requiredCount: targetIds.length,
  };
  return withObjective(sortie, objective, { objectiveId: objective.id, kind: 'ground' });
}

function addConvoyObjective(sortie: GeneratedSortie): GeneratedSortie | undefined {
  const routeId = sortie.combat.threats?.find(({ roadTravel }) => roadTravel !== undefined)?.roadTravel
    ?.routeId;
  if (!routeId) return undefined;
  if (!sortie.combat.roadRoutes?.some(({ id }) => id === routeId)) return undefined;
  const ids = (sortie.combat.threats ?? [])
    .filter(({ roadTravel }) => roadTravel?.routeId === routeId)
    .map(({ id }) => id);
  if (ids.length === 0) return undefined;
  const targetIds: [StableId, ...StableId[]] = [ids[0]!, ...ids.slice(1)];
  const objective: MissionObjective = {
    id: 'field-objective-convoy',
    type: 'destroy',
    label: 'Destroy road convoy',
    targetIds,
    requiredCount: targetIds.length,
  };
  return withObjective(sortie, objective, { objectiveId: objective.id, kind: 'convoy' });
}

function addSectorObjective(sortie: GeneratedSortie): GeneratedSortie {
  const anchor = GROUND_SLOT_IDS.flatMap((id) => {
    const threat = sortie.combat.threats?.find((candidate) => candidate.id === id);
    const equipment = sortie.equipment?.[id];
    return threat && equipment && PERSONNEL.has(equipment) ? [threat] : [];
  })[0];
  if (!anchor) throw new Error('Field sector objective requires a prepared personnel actor.');

  const additions = createSectorDefenders(sortie, anchor);
  if (additions.length !== 2) return addGroundObjective(sortie);
  const roster: [StableId, ...StableId[]] = [anchor.id, ...additions.map(({ id }) => id)];
  const actors = [anchor, ...additions];
  const center = Object.freeze({
    x: actors.reduce((sum, { position }) => sum + position.x, 0) / actors.length,
    y: anchor.position.y,
    z: actors.reduce((sum, { position }) => sum + position.z, 0) / actors.length,
  });
  const radius = Math.max(
    10,
    ...actors.map(
      ({ position, radius: actorRadius }) =>
        Math.hypot(position.x - center.x, position.z - center.z) + actorRadius + SECTOR_RADIUS_PADDING,
    ),
  );
  const objective: MissionObjective = {
    id: 'field-objective-sector',
    type: 'destroy',
    label: 'Clear field command sector',
    targetIds: roster,
    requiredCount: roster.length,
  };
  return withObjective(
    {
      ...sortie,
      combat: { ...sortie.combat, threats: [...(sortie.combat.threats ?? []), ...additions] },
      equipment: Object.freeze({
        ...sortie.equipment,
        'field-sector-defender-manpad': 'igla',
        'field-sector-defender-mortar': 'mortar-team',
      }),
      landmarks: [
        ...sortie.landmarks,
        ...additions.map(({ id, position, radius: actorRadius }) => ({
          id,
          kind: 'threat' as const,
          position,
          radius: actorRadius,
        })),
      ],
    },
    objective,
    { objectiveId: objective.id, kind: 'sector', center, radius },
  );
}

function createSectorDefenders(
  sortie: GeneratedSortie,
  anchor: ThreatDefinition,
): readonly ThreatDefinition[] {
  const profiles = [
    {
      id: 'field-sector-defender-manpad',
      radius: 0.55,
      armor: 36,
      hostileWeapon: 'manpad' as const,
    },
    {
      id: 'field-sector-defender-mortar',
      radius: 0.65,
      armor: 40,
      hostileWeapon: 'mortar' as const,
    },
  ];
  const reserved = (sortie.combat.threats ?? []).map(({ position, groundFootprintRadius, radius }) => ({
    position,
    radius: groundFootprintRadius ?? radius,
  }));
  reserved.push(
    ...(sortie.combat.supplies ?? []).map(({ position, radius }) => ({ position, radius })),
    ...sortie.landmarks
      .filter(({ kind }) => kind !== 'threat')
      .map(({ position, radius }) => ({ position, radius })),
  );
  const additions: ThreatDefinition[] = [];
  const rotation = (sortie.mission.seed >>> 2) % SECTOR_OFFSETS.length;
  for (const profile of profiles) {
    const offsets = [...SECTOR_OFFSETS.slice(rotation), ...SECTOR_OFFSETS.slice(0, rotation)];
    const placement = offsets
      .map(({ x, z }) => ({ x: anchor.position.x + x, z: anchor.position.z + z }))
      .find((position) => safePersonnelPosition(sortie, position, 0.7, anchor, reserved));
    if (!placement) continue;
    const support = surfaceHeight(sortie.world, placement.x, placement.z)!;
    const threat: ThreatDefinition = {
      id: profile.id,
      position: { ...placement, y: support + profile.radius },
      radius: profile.radius,
      armor: profile.armor,
      protectionClass: 'unarmored',
      attackProfile: 'infantry',
      hostileWeapon: profile.hostileWeapon,
      groundFootprintRadius: 0.7,
    };
    additions.push(threat);
    reserved.push({ position: threat.position, radius: 0.7 });
  }
  return additions;
}

function safePersonnelPosition(
  sortie: GeneratedSortie,
  position: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  radius: number,
  anchor: ThreatDefinition,
  reserved: readonly Readonly<{ position: Readonly<WorldVector3>; radius: number }>[],
): boolean {
  const support = surfaceHeight(sortie.world, position.x, position.z);
  const anchorSupport = surfaceHeight(sortie.world, anchor.position.x, anchor.position.z);
  if (support === undefined || anchorSupport === undefined || Math.abs(support - anchorSupport) > 1)
    return false;
  if (!hasRuntimeGroundSupport(sortie, position, radius, support)) return false;
  if (
    reserved.some(
      (actor) =>
        Math.hypot(position.x - actor.position.x, position.z - actor.position.z) < radius + actor.radius + 1,
    )
  )
    return false;
  if (overlapsAuthoredStructure(sortie, position, radius)) return false;
  return !(sortie.waterBodies ?? []).some((body) =>
    body.spans.some(
      (span) =>
        span.z < position.z + radius &&
        span.z + 1 > position.z - radius &&
        span.minX < position.x + radius &&
        span.maxX > position.x - radius,
    ),
  );
}

/** Mirrors the runtime footprint cell-center sampling and its 0.25-unit support tolerance. */
function hasRuntimeGroundSupport(
  sortie: GeneratedSortie,
  position: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  radius: number,
  supportHeight: number,
): boolean {
  const minX = position.x - radius;
  const maxX = position.x + radius;
  const minZ = position.z - radius;
  const maxZ = position.z + radius;
  if (minX < 0 || maxX > sortie.mission.worldSize.x || minZ < 0 || maxZ > sortie.mission.worldSize.z)
    return false;
  const cellSize = sortie.world.voxelSize;
  for (let z = Math.floor(minZ / cellSize); z < Math.ceil(maxZ / cellSize); z += 1) {
    for (let x = Math.floor(minX / cellSize); x < Math.ceil(maxX / cellSize); x += 1) {
      const sampleX = (x + 0.5) * cellSize;
      const sampleZ = (z + 0.5) * cellSize;
      const surface = surfaceHeight(sortie.world, sampleX, sampleZ);
      if (surface === undefined || Math.abs(surface - supportHeight) > 0.25) return false;
      if (waterLevelAt(sortie, sampleX, sampleZ) > surface) return false;
    }
  }
  return true;
}

function waterLevelAt(sortie: GeneratedSortie, x: number, z: number): number {
  return (
    sortie.waterBodies?.find((body) =>
      body.spans.some((span) => span.z <= z && span.z + 1 > z && span.minX <= x && span.maxX > x),
    )?.level ?? Number.NEGATIVE_INFINITY
  );
}

function overlapsAuthoredStructure(
  sortie: GeneratedSortie,
  position: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  radius: number,
): boolean {
  const scale = 1 / sortie.world.voxelSize;
  const minX = Math.floor((position.x - radius) * scale);
  const maxX = Math.ceil((position.x + radius) * scale) - 1;
  const minZ = Math.floor((position.z - radius) * scale);
  const maxZ = Math.ceil((position.z + radius) * scale) - 1;
  return sortie.structures.some(({ cells }) =>
    cells.some(({ x, z }) => x >= minX && x <= maxX && z >= minZ && z <= maxZ),
  );
}

function withObjective(
  sortie: GeneratedSortie,
  objective: MissionObjective,
  fieldObjective: GeneratedSortie['fieldObjective'],
): GeneratedSortie {
  return {
    ...sortie,
    mission: { ...sortie.mission, objectives: [...sortie.mission.objectives, objective] },
    fieldObjective,
  };
}
