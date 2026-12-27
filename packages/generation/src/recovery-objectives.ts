import type { MissionDefinition, MissionObjective, StableId, VoxelCoordinate } from '@voxel-strike/contracts';
import { surfaceHeight, type VoxelEdit } from '@voxel-strike/voxels';

import type { GeneratedLandmark, GeneratedSortie, RecoveryScenarioKind } from './types.js';
import { createFinalizedSortieReservationCheck } from './wide-installation-hover-pads.js';

interface RecoveryScenario {
  readonly kind: RecoveryScenarioKind;
  readonly replacedObjectiveId: StableId;
  readonly objective: Extract<MissionObjective, { type: 'rescue' | 'retrieve' }>;
  readonly subjectId: StableId;
}

/** Recasts one established installation recovery as a named field-recovery scenario. */
export function addRecoveryObjective(sortie: GeneratedSortie): GeneratedSortie {
  const scenario = createScenario(sortie);
  const objectives = sortie.mission.objectives.map((objective) =>
    objective.id === scenario.replacedObjectiveId ? scenario.objective : objective,
  );
  if (!objectives.includes(scenario.objective)) {
    throw new RangeError(`Recovery scenario requires objective ${scenario.replacedObjectiveId}.`);
  }
  const replacedLandmark = sortie.landmarks.find(
    ({ objectiveId }) => objectiveId === scenario.replacedObjectiveId,
  );
  if (!replacedLandmark) {
    throw new RangeError(`Recovery scenario requires landmark ${scenario.replacedObjectiveId}.`);
  }
  const landmark: GeneratedLandmark = {
    ...replacedLandmark,
    id: scenario.subjectId,
    objectiveId: scenario.objective.id,
  };

  const updated = {
    ...sortie,
    mission: { ...sortie.mission, objectives } as MissionDefinition,
    landmarks: sortie.landmarks.map((candidate) => (candidate === replacedLandmark ? landmark : candidate)),
    recoveryScenario: { objectiveId: scenario.objective.id, kind: scenario.kind },
  };
  return scenario.kind === 'crash-black-box' ? addCrashWreck(updated, landmark) : updated;
}

function createScenario(sortie: GeneratedSortie): RecoveryScenario {
  switch (sortie.mission.seed % 3) {
    case 0:
      return replaceInteraction(sortie, {
        kind: 'prisoner-of-war',
        replacedObjectiveId: 'retrieve-base-intelligence',
        objectiveId: 'rescue-prisoner-of-war',
        label: 'Rescue prisoner of war',
        subjectId: 'prisoner-of-war',
        type: 'rescue',
      });
    case 1:
      return replaceInteraction(sortie, {
        kind: 'downed-pilot',
        replacedObjectiveId: 'rescue-airfield-crew',
        objectiveId: 'rescue-downed-pilot',
        label: 'Evacuate downed pilot',
        subjectId: 'downed-pilot',
        type: 'rescue',
      });
    case 2:
      return replaceInteraction(sortie, {
        kind: 'crash-black-box',
        replacedObjectiveId: 'retrieve-base-intelligence',
        objectiveId: 'retrieve-crash-black-box',
        label: 'Recover crash-site black box',
        subjectId: 'crash-black-box',
        type: 'retrieve',
      });
    default:
      throw new Error('Unsigned seed produced an invalid recovery scenario selector.');
  }
}

type ScenarioInput =
  | {
      readonly kind: RecoveryScenarioKind;
      readonly replacedObjectiveId: StableId;
      readonly objectiveId: StableId;
      readonly label: string;
      readonly subjectId: StableId;
      readonly type: 'rescue';
    }
  | {
      readonly kind: RecoveryScenarioKind;
      readonly replacedObjectiveId: StableId;
      readonly objectiveId: StableId;
      readonly label: string;
      readonly subjectId: StableId;
      readonly type: 'retrieve';
    };

function replaceInteraction(sortie: GeneratedSortie, input: ScenarioInput): RecoveryScenario {
  const alternateObjectiveId =
    input.replacedObjectiveId === 'rescue-airfield-crew'
      ? 'retrieve-base-intelligence'
      : 'rescue-airfield-crew';
  const selectedObjectiveId = hasWidePad(sortie, input.replacedObjectiveId)
    ? input.replacedObjectiveId
    : hasWidePad(sortie, alternateObjectiveId)
      ? alternateObjectiveId
      : input.replacedObjectiveId;
  const replaced = sortie.mission.objectives.find(({ id }) => id === selectedObjectiveId);
  if (!replaced || (replaced.type !== 'rescue' && replaced.type !== 'retrieve')) {
    throw new RangeError(`Recovery scenario requires interaction ${selectedObjectiveId}.`);
  }
  const shared = {
    id: input.objectiveId,
    label: input.label,
    pickupPosition: replaced.pickupPosition,
    prerequisiteIds: replaced.prerequisiteIds,
  };
  const objective: Extract<MissionObjective, { type: 'rescue' | 'retrieve' }> =
    input.type === 'rescue'
      ? { ...shared, type: 'rescue', personId: input.subjectId }
      : { ...shared, type: 'retrieve', itemId: input.subjectId };
  return {
    kind: input.kind,
    replacedObjectiveId: selectedObjectiveId,
    objective,
    subjectId: input.subjectId,
  };
}

function hasWidePad(sortie: GeneratedSortie, objectiveId: StableId): boolean {
  return sortie.landmarks.some((landmark) => landmark.objectiveId === objectiveId && landmark.radius >= 6.5);
}

const CRASH_WRECK_ID = 'recovery-crash-wreck';
const METAL = 4;
const WRECK_OFFSETS = [
  { x: 10, z: 0 },
  { x: -10, z: 0 },
  { x: 0, z: 10 },
  { x: 0, z: -10 },
  { x: 10, z: 10 },
  { x: -10, z: 10 },
  { x: 10, z: -10 },
  { x: -10, z: -10 },
  { x: 14, z: 0 },
  { x: -14, z: 0 },
  { x: 0, z: 14 },
  { x: 0, z: -14 },
  { x: 18, z: 0 },
  { x: -18, z: 0 },
  { x: 0, z: 18 },
  { x: 0, z: -18 },
  { x: 18, z: 18 },
  { x: -18, z: 18 },
  { x: 18, z: -18 },
  { x: -18, z: -18 },
  { x: 24, z: 0 },
  { x: -24, z: 0 },
  { x: 0, z: 24 },
  { x: 0, z: -24 },
  { x: 24, z: 24 },
  { x: -24, z: 24 },
  { x: 24, z: -24 },
  { x: -24, z: -24 },
] as const;
const WRECK_BASE_PATTERN = [
  ...[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((x) => ({ x, z: 0 })),
  ...[-3, -2, -1, 1, 2, 3].map((z) => ({ x: 0, z })),
  { x: 3, z: -2 },
  { x: 3, z: -1 },
  { x: 3, z: 1 },
  { x: 3, z: 2 },
] as const;

function addCrashWreck(sortie: GeneratedSortie, pickup: GeneratedLandmark): GeneratedSortie {
  const conflicts = createFinalizedSortieReservationCheck(sortie);
  let plan: ReturnType<typeof planCrashWreck> = undefined;
  for (const offset of WRECK_OFFSETS) {
    plan = planCrashWreck(sortie, pickup.position.x + offset.x, pickup.position.z + offset.z, conflicts);
    if (plan) break;
  }
  if (!plan) return substituteDownedPilot(sortie);

  sortie.world.applyEdits(plan.edits);
  return {
    ...sortie,
    structures: [...sortie.structures, { id: CRASH_WRECK_ID, cells: plan.cells }],
    landmarks: [
      ...sortie.landmarks,
      {
        id: CRASH_WRECK_ID,
        kind: 'structure',
        position: plan.position,
        radius: 3,
      },
    ],
  };
}

function substituteDownedPilot(sortie: GeneratedSortie): GeneratedSortie {
  const objectiveId = sortie.recoveryScenario?.objectiveId;
  const replaced = sortie.mission.objectives.find(({ id }) => id === objectiveId);
  if (!replaced || (replaced.type !== 'rescue' && replaced.type !== 'retrieve')) {
    throw new Error('Crash-wreck fallback requires the assigned recovery objective.');
  }
  const objective: Extract<MissionObjective, { type: 'rescue' }> = {
    id: 'rescue-downed-pilot',
    type: 'rescue',
    label: 'Evacuate downed pilot',
    personId: 'downed-pilot',
    pickupPosition: replaced.pickupPosition,
    prerequisiteIds: replaced.prerequisiteIds,
  };
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      objectives: sortie.mission.objectives.map((candidate) =>
        candidate === replaced ? objective : candidate,
      ),
    } as MissionDefinition,
    landmarks: sortie.landmarks.map((landmark) =>
      landmark.objectiveId === objectiveId
        ? { ...landmark, id: objective.personId, objectiveId: objective.id }
        : landmark,
    ),
    recoveryScenario: { objectiveId: objective.id, kind: 'downed-pilot' },
  };
}

function planCrashWreck(
  sortie: GeneratedSortie,
  x: number,
  z: number,
  conflicts: (bounds: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>) => boolean,
):
  | {
      readonly cells: readonly VoxelCoordinate[];
      readonly edits: readonly VoxelEdit[];
      readonly position: Readonly<{ x: number; y: number; z: number }>;
    }
  | undefined {
  const scale = 1 / sortie.world.voxelSize;
  const anchor = { x: Math.floor(x * scale), z: Math.floor(z * scale) };
  const base = WRECK_BASE_PATTERN.map(({ x: dx, z: dz }) => ({
    x: anchor.x + dx,
    z: anchor.z + dz,
  }));
  const heights = base.map((coordinate) =>
    surfaceHeight(
      sortie.world,
      (coordinate.x + 0.5) * sortie.world.voxelSize,
      (coordinate.z + 0.5) * sortie.world.voxelSize,
    ),
  );
  const y = heights[0];
  if (y === undefined || heights.some((height) => height !== y)) return undefined;
  const baseY = Math.round(y * scale);
  const cells: VoxelCoordinate[] = [
    ...base.map(({ x, z }) => ({ x, y: baseY, z })),
    ...[-2, -1, 0, 1, 2].map((dx) => ({ x: anchor.x + dx, y: baseY + 1, z: anchor.z })),
  ];
  if (
    cells.some(
      (coordinate) =>
        coordinate.x < 0 ||
        coordinate.y < 0 ||
        coordinate.z < 0 ||
        coordinate.x >= sortie.world.dimensions.x ||
        coordinate.y >= sortie.world.dimensions.y ||
        coordinate.z >= sortie.world.dimensions.z ||
        sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0,
    )
  ) {
    return undefined;
  }
  const position = {
    x: (anchor.x + 0.5) * sortie.world.voxelSize,
    y,
    z: (anchor.z + 0.5) * sortie.world.voxelSize,
  };
  const bounds = {
    minX: Math.min(...cells.map((cell) => cell.x)) * sortie.world.voxelSize,
    maxX: (Math.max(...cells.map((cell) => cell.x)) + 1) * sortie.world.voxelSize,
    minZ: Math.min(...cells.map((cell) => cell.z)) * sortie.world.voxelSize,
    maxZ: (Math.max(...cells.map((cell) => cell.z)) + 1) * sortie.world.voxelSize,
  };
  if (conflicts(bounds)) return undefined;
  return {
    cells,
    edits: cells.map((coordinate) => ({ coordinate, materialId: METAL })),
    position,
  };
}
