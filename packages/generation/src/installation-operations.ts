import type { MissionDefinition, MissionObjective, StableId, WorldVector3 } from '@voxel-strike/contracts';
import type { ThreatDefinition } from '@voxel-strike/simulation';
import { surfaceHeight, type StructureDefinition } from '@voxel-strike/voxels';

import type { ExplosiveProtectedFootprint } from './explosive-installations.js';
import { coordinateNoise } from './random.js';
import type {
  GeneratedInstallation,
  GeneratedLandmark,
  GeneratedSortie,
  GroundEquipmentId,
} from './types.js';

const HOVER_SUPPORT_RADIUS = 3.5;
const EXPLOSIVE_CLEARANCE_RADIUS = 10;
const PLACEMENT_SALT = 0x4f50_5331;
const FORBIDDEN_OPERATION_SURFACES = new Set([20, 21, 24]);

interface HorizontalBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface PlacementCandidate {
  readonly position: Readonly<Pick<WorldVector3, 'x' | 'z'>>;
  readonly rank: number;
}

interface DefenderProfile {
  readonly suffix: string;
  readonly equipment: GroundEquipmentId;
  readonly radius: number;
  readonly footprintRadius: number;
  readonly armor: number;
  readonly protectionClass: NonNullable<ThreatDefinition['protectionClass']>;
  readonly attackProfile: NonNullable<ThreatDefinition['attackProfile']>;
  readonly hostileWeapon: NonNullable<ThreatDefinition['hostileWeapon']>;
}

interface SiteOperation {
  readonly installation: GeneratedInstallation;
  readonly interaction: Readonly<WorldVector3>;
  readonly objectiveId: StableId;
  readonly destroyObjectiveId: StableId;
  readonly subjectId: StableId;
  readonly defenders: readonly ThreatDefinition[];
  readonly equipment: Readonly<Record<StableId, GroundEquipmentId>>;
}

const DEFENDERS: Readonly<Record<GeneratedInstallation['kind'], readonly DefenderProfile[]>> = {
  airfield: [
    {
      suffix: 'tunguska',
      equipment: '2k22-tunguska-m',
      radius: 1.45,
      footprintRadius: 1.65,
      armor: 60,
      protectionClass: 'light',
      attackProfile: 'air-defense',
      hostileWeapon: 'autocannon',
    },
    {
      suffix: 'osa',
      equipment: '9k33-osa',
      radius: 1.45,
      footprintRadius: 1.6,
      armor: 64,
      protectionClass: 'light',
      attackProfile: 'strategic-defense',
      hostileWeapon: 'sam',
    },
  ],
  base: [
    {
      suffix: 'bmp',
      equipment: 'bmp-2',
      radius: 1.4,
      footprintRadius: 1.6,
      armor: 72,
      protectionClass: 'light',
      attackProfile: 'armored',
      hostileWeapon: 'autocannon',
    },
    {
      suffix: 'tank',
      equipment: 't-72',
      radius: 1.6,
      footprintRadius: 1.75,
      armor: 90,
      protectionClass: 'heavy',
      attackProfile: 'armored',
      hostileWeapon: 'tank-shell',
    },
  ],
};

/** Adds two independently gated installation operations to a finalized base battlefield. */
export function addInstallationOperations(sortie: GeneratedSortie): GeneratedSortie {
  if (!sortie.installations || sortie.installations.length !== 2) {
    throw new RangeError('Installation operations require two finalized military installations.');
  }
  const originalDestroy = sortie.mission.objectives.find(({ type }) => type === 'destroy');
  if (!originalDestroy || originalDestroy.type !== 'destroy' || originalDestroy.targetIds.length !== 2) {
    throw new RangeError('Installation operations require two original fixed targets.');
  }
  const originalTargets = new Set(originalDestroy.targetIds);
  const existingThreats = sortie.combat.threats ?? [];
  const existingActors = [
    ...existingThreats.map(({ position, groundFootprintRadius, radius }) => ({
      position,
      radius: groundFootprintRadius ?? radius,
    })),
    ...(sortie.combat.supplies ?? []).map(({ position, radius }) => ({ position, radius })),
  ];
  const operations = sortie.installations.map((installation, siteIndex) =>
    planSiteOperation(sortie, installation, siteIndex, existingActors),
  );
  const threats = [...existingThreats, ...operations.flatMap(({ defenders }) => defenders)];
  const equipment = Object.freeze(
    Object.assign({}, sortie.equipment, ...operations.map(({ equipment: additions }) => additions)),
  );
  const objectives = operations.flatMap((operation): MissionObjective[] => {
    const targetIds = [operation.installation.targetId, ...operation.defenders.map(({ id }) => id)];
    const destroy = {
      id: operation.destroyObjectiveId,
      type: 'destroy' as const,
      label:
        operation.installation.kind === 'airfield'
          ? 'Neutralize airfield defenses'
          : 'Neutralize base defenses',
      targetIds,
      requiredCount: targetIds.length,
    };
    const interaction =
      operation.installation.kind === 'airfield'
        ? {
            id: operation.objectiveId,
            type: 'rescue' as const,
            label: 'Rescue airfield crew',
            personId: operation.subjectId,
            pickupPosition: operation.interaction,
            prerequisiteIds: [operation.destroyObjectiveId],
          }
        : {
            id: operation.objectiveId,
            type: 'retrieve' as const,
            label: 'Retrieve base intelligence',
            itemId: operation.subjectId,
            pickupPosition: operation.interaction,
            prerequisiteIds: [operation.destroyObjectiveId],
          };
    return [destroy, interaction] as MissionObjective[];
  });
  const replacedObjectiveIds = new Set(
    sortie.mission.objectives.filter(({ id }) => id !== originalDestroy.id).map(({ id }) => id),
  );
  const defenderLandmarks: GeneratedLandmark[] = operations.flatMap(({ defenders }) =>
    defenders.map(({ id, position, radius }) => ({ id, kind: 'threat' as const, position, radius })),
  );
  const interactionLandmarks: GeneratedLandmark[] = operations.map((operation) => ({
    id: operation.subjectId,
    kind: 'objective',
    objectiveId: operation.objectiveId,
    position: operation.interaction,
    radius: HOVER_SUPPORT_RADIUS,
  }));

  if (operations.some(({ installation }) => !originalTargets.has(installation.targetId))) {
    throw new Error('Installation operation target identity does not match the original mission.');
  }
  return {
    ...sortie,
    mission: { ...sortie.mission, objectives } as MissionDefinition,
    combat: { ...sortie.combat, threats },
    equipment,
    landmarks: [
      ...sortie.landmarks.filter(
        ({ kind, objectiveId }) => kind !== 'objective' && !replacedObjectiveIds.has(objectiveId ?? ''),
      ),
      ...defenderLandmarks,
      ...interactionLandmarks,
    ],
  };
}

/** Returns the blast exclusion zones required by the operation hover sites. */
export function installationOperationProtectedFootprints(
  sortie: GeneratedSortie,
): readonly ExplosiveProtectedFootprint[] {
  const objectiveIds = new Set(
    sortie.mission.objectives
      .filter(({ type }) => type === 'rescue' || type === 'retrieve')
      .map(({ id }) => id),
  );
  return sortie.landmarks
    .filter(({ objectiveId }) => objectiveId !== undefined && objectiveIds.has(objectiveId))
    .map(({ position }) => ({ position, radius: EXPLOSIVE_CLEARANCE_RADIUS }));
}

function planSiteOperation(
  sortie: GeneratedSortie,
  installation: GeneratedInstallation,
  siteIndex: number,
  existingActors: readonly Readonly<{ position: Readonly<WorldVector3>; radius: number }>[],
): SiteOperation {
  const structures = installation.structureIds.map((id) => {
    const structure = sortie.structures.find((candidate) => candidate.id === id);
    if (!structure) throw new RangeError(`Installation metadata references missing structure ${id}.`);
    return horizontalBounds(sortie, structure);
  });
  const interactionCandidates = collectCandidates(
    sortie,
    installation,
    structures,
    siteIndex,
    HOVER_SUPPORT_RADIUS,
  );
  const interactionCandidate = interactionCandidates.find((candidate) =>
    isSeparated(candidate.position, existingActors, HOVER_SUPPORT_RADIUS + 1),
  );
  if (!interactionCandidate) {
    throw new Error(`Unable to reserve an operation hover site at ${installation.id}.`);
  }
  const reserved = [
    ...existingActors,
    { position: interactionCandidate.position, radius: HOVER_SUPPORT_RADIUS + 2 },
  ];
  const defenders: ThreatDefinition[] = [];
  const equipment: Record<StableId, GroundEquipmentId> = {};
  for (const profile of DEFENDERS[installation.kind]) {
    const defenderCandidates = collectCandidates(
      sortie,
      installation,
      structures,
      siteIndex,
      profile.footprintRadius,
    );
    const candidate = defenderCandidates.find(({ position }) =>
      isSeparated(position, reserved, profile.footprintRadius + 1),
    );
    if (!candidate) throw new Error(`Unable to place all operation defenders at ${installation.id}.`);
    const id = `${installation.id}-defender-${profile.suffix}`;
    const support = surfaceHeight(sortie.world, candidate.position.x, candidate.position.z);
    if (support === undefined) throw new Error(`Operation defender ${id} lacks terrain support.`);
    const threat: ThreatDefinition = {
      id,
      position: { ...candidate.position, y: support + profile.radius },
      radius: profile.radius,
      armor: profile.armor,
      protectionClass: profile.protectionClass,
      attackProfile: profile.attackProfile,
      hostileWeapon: profile.hostileWeapon,
      groundFootprintRadius: profile.footprintRadius,
    };
    defenders.push(threat);
    equipment[id] = profile.equipment;
    reserved.push({ position: threat.position, radius: profile.footprintRadius });
  }
  const interaction = {
    ...interactionCandidate.position,
    y: installation.position.y,
  };
  return {
    installation,
    interaction,
    objectiveId: installation.kind === 'airfield' ? 'rescue-airfield-crew' : 'retrieve-base-intelligence',
    destroyObjectiveId:
      installation.kind === 'airfield' ? 'neutralize-airfield-defenses' : 'neutralize-base-defenses',
    subjectId: installation.kind === 'airfield' ? 'airfield-crew' : 'base-intelligence-case',
    defenders,
    equipment: Object.freeze(equipment),
  };
}

function collectCandidates(
  sortie: GeneratedSortie,
  installation: GeneratedInstallation,
  structures: readonly HorizontalBounds[],
  siteIndex: number,
  radius: number,
): readonly PlacementCandidate[] {
  const candidates: PlacementCandidate[] = [];
  const { bounds } = installation;
  for (let z = Math.ceil(bounds.minZ + radius - 0.5); z <= bounds.maxZ - radius - 0.5; z += 1)
    for (let x = Math.ceil(bounds.minX + radius - 0.5); x <= bounds.maxX - radius - 0.5; x += 1) {
      const position = { x: x + 0.5, z: z + 0.5 };
      if (!hasFlatSupport(sortie, installation, position, radius)) continue;
      if (structures.some((structure) => overlapsCircle(structure, position, radius + 0.5))) {
        continue;
      }
      candidates.push({
        position,
        rank: coordinateNoise(sortie.mission.seed ^ PLACEMENT_SALT ^ (siteIndex * 0x9e37), x, z),
      });
    }
  return candidates.sort(
    (left, right) =>
      left.rank - right.rank || left.position.z - right.position.z || left.position.x - right.position.x,
  );
}

function hasFlatSupport(
  sortie: GeneratedSortie,
  installation: GeneratedInstallation,
  position: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  radius: number,
): boolean {
  const scale = 1 / sortie.world.voxelSize;
  const supportHeight = installation.position.y * scale;
  const minX = Math.floor((position.x - radius) * scale),
    maxX = Math.ceil((position.x + radius) * scale),
    minZ = Math.floor((position.z - radius) * scale),
    maxZ = Math.ceil((position.z + radius) * scale);
  for (let z = minZ; z < maxZ; z += 1)
    for (let x = minX; x < maxX; x += 1) {
      if (sortie.world.getColumnSurfaceHeight(x, z) !== supportHeight) return false;
      if (FORBIDDEN_OPERATION_SURFACES.has(sortie.world.getVoxel(x, supportHeight - 1, z))) return false;
    }
  for (const body of sortie.waterBodies ?? [])
    if (
      body.spans.some(
        (span) =>
          span.z < position.z + radius &&
          span.z + 1 > position.z - radius &&
          span.minX < position.x + radius &&
          span.maxX > position.x - radius,
      )
    )
      return false;
  return true;
}

function horizontalBounds(sortie: GeneratedSortie, structure: StructureDefinition): HorizontalBounds {
  const first = structure.cells[0];
  if (!first) throw new RangeError(`Installation structure ${structure.id} is empty.`);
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

function overlapsCircle(
  bounds: HorizontalBounds,
  position: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  radius: number,
): boolean {
  const closestX = Math.max(bounds.minX, Math.min(position.x, bounds.maxX));
  const closestZ = Math.max(bounds.minZ, Math.min(position.z, bounds.maxZ));
  return Math.hypot(position.x - closestX, position.z - closestZ) < radius;
}

function isSeparated(
  position: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  actors: readonly Readonly<{ position: Readonly<Pick<WorldVector3, 'x' | 'z'>>; radius: number }>[],
  radius: number,
): boolean {
  return actors.every(
    (actor) =>
      Math.hypot(position.x - actor.position.x, position.z - actor.position.z) >= radius + actor.radius,
  );
}
