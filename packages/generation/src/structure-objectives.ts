import type { DestroyStructureObjective, VoxelCoordinate, WorldVector3 } from '@voxel-strike/contracts';
import type { StructureDefinition } from '@voxel-strike/voxels';

import type { GeneratedSortie } from './types.js';

export type StructureObjectiveTargetKind = DestroyStructureObjective['targetKind'];

interface EligibleStructure {
  readonly definition: StructureDefinition;
  readonly targetKind: StructureObjectiveTargetKind;
  readonly solidCells: readonly VoxelCoordinate[];
}

const TARGET_KINDS: readonly StructureObjectiveTargetKind[] = Object.freeze([
  'bridge',
  'fuel-tank',
  'communications-post',
  'radar',
]);

const LABELS: Readonly<Record<StructureObjectiveTargetKind, string>> = Object.freeze({
  bridge: 'Breach river bridge',
  'fuel-tank': 'Destroy fuel tank',
  'communications-post': 'Destroy communications post',
  radar: 'Destroy radar installation',
});

const THRESHOLDS: Readonly<
  Record<
    Exclude<StructureObjectiveTargetKind, 'fuel-tank'>,
    Readonly<{ ratio: number; minimum: number; maximum: number }>
  >
> = Object.freeze({
  bridge: Object.freeze({ ratio: 0.24, minimum: 16, maximum: 48 }),
  'communications-post': Object.freeze({ ratio: 0.12, minimum: 32, maximum: 96 }),
  radar: Object.freeze({ ratio: 0.18, minimum: 12, maximum: 48 }),
});

/** Adds one deterministic objective against an existing, authoritatively owned structure. */
export function addStructureObjective(sortie: GeneratedSortie): GeneratedSortie {
  const eligible = collectEligibleStructures(sortie);
  const preferredIndex = sortie.mission.seed % TARGET_KINDS.length;
  let selected: EligibleStructure | undefined;
  for (let offset = 0; offset < TARGET_KINDS.length && selected === undefined; offset += 1) {
    const targetKind = TARGET_KINDS[(preferredIndex + offset) % TARGET_KINDS.length]!;
    selected = eligible.find((candidate) => candidate.targetKind === targetKind);
  }
  if (selected === undefined) {
    throw new Error('Structure objective requires at least one supported solid authored structure.');
  }

  const initialVoxelCount = selected.solidCells.length;
  const targetKind = selected.targetKind;
  const objective = {
    id: `structure-objective-${targetKind}`,
    type: 'destroy-structure' as const,
    label: LABELS[targetKind],
    structureId: selected.definition.id,
    targetKind,
    targetPosition: targetAnchor(sortie, selected),
    initialVoxelCount,
    requiredRemovedVoxels: requiredRemovedVoxels(targetKind, initialVoxelCount),
  } satisfies DestroyStructureObjective;

  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      objectives: [...sortie.mission.objectives, objective],
    },
  };
}

function collectEligibleStructures(sortie: GeneratedSortie): readonly EligibleStructure[] {
  const fuelTankIds = new Set(
    (sortie.combat.explosives ?? []).filter(({ kind }) => kind === 'fuel-tank').map(({ id }) => id),
  );
  const eligible: EligibleStructure[] = [];
  for (const definition of [...sortie.structures].sort(({ id: left }, { id: right }) =>
    left.localeCompare(right),
  )) {
    const targetKind = targetKindFor(definition.id, fuelTankIds);
    if (targetKind === undefined) continue;
    const solidCells = definition.cells.filter((coordinate) =>
      sortie.world.isSolidMaterial(sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z)),
    );
    if (solidCells.length === 0) continue;
    eligible.push({ definition, targetKind, solidCells });
  }
  return eligible;
}

function targetKindFor(
  structureId: string,
  fuelTankIds: ReadonlySet<string>,
): StructureObjectiveTargetKind | undefined {
  if (structureId.startsWith('water-bridge-')) return 'bridge';
  if (fuelTankIds.has(structureId)) return 'fuel-tank';
  if (structureId.startsWith('installation-base-command-')) return 'communications-post';
  if (structureId.startsWith('installation-base-radar-')) return 'radar';
  return undefined;
}

function requiredRemovedVoxels(targetKind: StructureObjectiveTargetKind, initialVoxelCount: number): number {
  // The explosive runtime removes the complete source structure when the tank
  // detonates; pre-ignition hits still surface as partial objective progress.
  if (targetKind === 'fuel-tank') return initialVoxelCount;
  const threshold = THRESHOLDS[targetKind];
  return Math.min(
    initialVoxelCount,
    Math.max(threshold.minimum, Math.ceil(initialVoxelCount * threshold.ratio)),
    threshold.maximum,
  );
}

function targetAnchor(sortie: GeneratedSortie, target: EligibleStructure): Readonly<WorldVector3> {
  const cells = target.solidCells;
  const centerX = cells.reduce((sum, { x }) => sum + x, 0) / cells.length;
  const centerZ = cells.reduce((sum, { z }) => sum + z, 0) / cells.length;
  const minimumY = Math.min(...cells.map(({ y }) => y));
  const desiredY =
    target.targetKind === 'bridge'
      ? Math.max(...cells.map(({ y }) => y))
      : minimumY + Math.round(1.25 / sortie.world.voxelSize);
  const exposed = cells.filter((cell) => isHorizontallyExposed(sortie, cell));
  const candidates = exposed.length > 0 ? exposed : cells;
  const coordinate = [...candidates].sort((left, right) => {
    const heightDifference = Math.abs(left.y - desiredY) - Math.abs(right.y - desiredY);
    if (heightDifference !== 0) return heightDifference;
    const leftDistance = (left.x - centerX) ** 2 + (left.z - centerZ) ** 2;
    const rightDistance = (right.x - centerX) ** 2 + (right.z - centerZ) ** 2;
    if (leftDistance !== rightDistance) return leftDistance - rightDistance;
    return left.y - right.y || left.z - right.z || left.x - right.x;
  })[0]!;
  const voxelSize = sortie.world.voxelSize;
  return Object.freeze({
    x: (coordinate.x + 0.5) * voxelSize,
    y: (coordinate.y + 0.5) * voxelSize,
    z: (coordinate.z + 0.5) * voxelSize,
  });
}

function isHorizontallyExposed(sortie: GeneratedSortie, coordinate: VoxelCoordinate): boolean {
  const neighbors: readonly (readonly [number, number])[] = [
    [coordinate.x - 1, coordinate.z],
    [coordinate.x + 1, coordinate.z],
    [coordinate.x, coordinate.z - 1],
    [coordinate.x, coordinate.z + 1],
  ];
  return neighbors.some(([x, z]) => !sortie.world.isSolidMaterial(sortie.world.getVoxel(x, coordinate.y, z)));
}
