import type {
  MissionObjective,
  ScanObjective,
  StableId,
  VoxelCoordinate,
  WorldVector3,
} from '@voxel-strike/contracts';
import type { StructureDefinition } from '@voxel-strike/voxels';

import type { GeneratedSortie } from './types.js';

const REQUIRED_SCAN_TICKS = 120;
const MAXIMUM_RANGE = 36;
const FRAMING_RADIUS = 2;
const MINIMUM_POINT_SEPARATION = FRAMING_RADIUS * 2 + 1;

interface ObservationSubject {
  readonly structure: StructureDefinition;
  readonly targetPosition: Readonly<WorldVector3>;
  readonly label: string;
}

/** Replaces the generated field assignment with either one photo or three area observations. */
export function addReconObjective(sortie: GeneratedSortie): GeneratedSortie {
  return (sortie.mission.seed & 32) === 0 ? addPhotoObjective(sortie) : addAreaObjectives(sortie);
}

function addPhotoObjective(sortie: GeneratedSortie): GeneratedSortie {
  const candidates = observationSubjects(sortie);
  if (candidates.length === 0) {
    throw new Error('Photo reconnaissance requires one solid authored installation structure.');
  }
  const subject = candidates[Math.floor(sortie.mission.seed / 64) % candidates.length]!;
  const objective = scanObjective(
    'recon-photo-subject',
    `Photograph ${subject.label}`,
    subject.targetPosition,
    subject.structure.id,
  );
  return withRecon(sortie, [objective]);
}

function addAreaObjectives(sortie: GeneratedSortie): GeneratedSortie {
  const selected: ObservationSubject[] = [];
  for (const candidate of observationSubjects(sortie)) {
    if (
      selected.every(
        ({ targetPosition }) =>
          Math.hypot(
            targetPosition.x - candidate.targetPosition.x,
            targetPosition.z - candidate.targetPosition.z,
          ) >= MINIMUM_POINT_SEPARATION,
      )
    ) {
      selected.push(candidate);
    }
    if (selected.length === 3) break;
  }
  if (selected.length !== 3) {
    return addPhotoObjective(sortie);
  }
  const objectives = selected.map((subject, index) =>
    scanObjective(`recon-area-point-${index + 1}`, `Observe ${subject.label}`, subject.targetPosition),
  );
  return withRecon(sortie, objectives);
}

function scanObjective(
  id: StableId,
  label: string,
  targetPosition: Readonly<WorldVector3>,
  subjectStructureId?: StableId,
): ScanObjective {
  return {
    id,
    type: 'scan',
    label,
    targetPosition,
    ...(subjectStructureId === undefined ? {} : { subjectStructureId }),
    requiredScanTicks: REQUIRED_SCAN_TICKS,
    maximumRange: MAXIMUM_RANGE,
    framingRadius: FRAMING_RADIUS,
  };
}

function withRecon(sortie: GeneratedSortie, objectives: readonly MissionObjective[]): GeneratedSortie {
  return {
    ...sortie,
    mission: { ...sortie.mission, objectives: [...sortie.mission.objectives, ...objectives] },
  };
}

function observationSubjects(sortie: GeneratedSortie): readonly ObservationSubject[] {
  const installationStructureIds = new Set(
    (sortie.installations ?? []).flatMap(({ structureIds }) => structureIds),
  );
  const destroyTargets = new Set(
    sortie.mission.objectives.flatMap((objective) =>
      objective.type === 'destroy-structure' ? [objective.structureId] : [],
    ),
  );
  return [...sortie.structures]
    .filter(({ id }) => installationStructureIds.has(id) && !destroyTargets.has(id) && supportedSubject(id))
    .sort(
      ({ id: left }, { id: right }) =>
        subjectPriority(left) - subjectPriority(right) || left.localeCompare(right),
    )
    .flatMap((structure) => {
      const targetPosition = observationAnchor(sortie, structure);
      return targetPosition ? [{ structure, targetPosition, label: subjectLabel(structure.id) }] : [];
    });
}

function supportedSubject(id: string): boolean {
  return /-(radar|command|hangar|watchtower)-/.test(id);
}

function subjectPriority(id: string): number {
  if (id.includes('-radar-')) return 0;
  if (id.includes('-command-')) return 1;
  if (id.includes('-hangar-')) return 2;
  return 3;
}

function subjectLabel(id: string): string {
  const site = id.startsWith('installation-airfield-') ? 'airfield' : 'base';
  if (id.includes('-radar-')) return `${site} radar`;
  if (id.includes('-command-')) return `${site} command post`;
  if (id.includes('-hangar-')) return `${site} hangar`;
  return `${site} watchtower`;
}

/** Places the marker just above a top exposed voxel, where a sightline can terminate without self-obstruction. */
function observationAnchor(
  sortie: GeneratedSortie,
  structure: StructureDefinition,
): Readonly<WorldVector3> | undefined {
  const solidCells = structure.cells.filter((coordinate) =>
    sortie.world.isSolidMaterial(sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z)),
  );
  if (solidCells.length === 0) return undefined;
  const exposed = solidCells.filter(
    ({ x, y, z }) => !sortie.world.isSolidMaterial(sortie.world.getVoxel(x, y + 1, z)),
  );
  const candidates = exposed.length > 0 ? exposed : solidCells;
  const centerX = solidCells.reduce((sum, { x }) => sum + x, 0) / solidCells.length;
  const centerZ = solidCells.reduce((sum, { z }) => sum + z, 0) / solidCells.length;
  const coordinate = [...candidates].sort((left, right) =>
    compareAnchorCells(left, right, centerX, centerZ),
  )[0]!;
  const voxelSize = sortie.world.voxelSize;
  return Object.freeze({
    x: (coordinate.x + 0.5) * voxelSize,
    y: (coordinate.y + 1) * voxelSize + Math.min(0.05, voxelSize / 4),
    z: (coordinate.z + 0.5) * voxelSize,
  });
}

function compareAnchorCells(
  left: VoxelCoordinate,
  right: VoxelCoordinate,
  centerX: number,
  centerZ: number,
): number {
  if (left.y !== right.y) return right.y - left.y;
  const leftDistance = (left.x - centerX) ** 2 + (left.z - centerZ) ** 2;
  const rightDistance = (right.x - centerX) ** 2 + (right.z - centerZ) ** 2;
  return leftDistance - rightDistance || left.z - right.z || left.x - right.x;
}
