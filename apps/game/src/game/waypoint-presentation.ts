import type { SortieSnapshot, WorldVector3 } from '@voxel-strike/contracts';
import { isObjectiveAvailable } from '@voxel-strike/simulation';

import type { SortiePresentation } from './sortie-replay';
import { GROUND_EQUIPMENT_PRESENTATION } from './equipment-presentation';
import { enemyHelicopterName } from './aerial-threat-view';

export type WaypointKind =
  'air-defense' | 'defense' | 'launcher' | 'objective' | 'scan' | 'allied-target' | 'extraction';

export interface SelectedWaypoint {
  readonly id: string;
  readonly kind: WaypointKind;
  readonly name: string;
  readonly position: Readonly<WorldVector3>;
}

export interface FieldObjectivePresentation {
  readonly assignment: NonNullable<SortiePresentation['fieldObjective']>;
  readonly objective: Extract<SortiePresentation['mission']['objectives'][number], { type: 'destroy' }>;
  readonly status: SortieSnapshot['objectives'][number]['status'];
  readonly liveTargets: readonly SortieSnapshot['combat']['threats'][number][];
}

export interface StructureObjectivePresentation {
  readonly objective: Extract<
    SortiePresentation['mission']['objectives'][number],
    { type: 'destroy-structure' }
  >;
  readonly status: SortieSnapshot['objectives'][number]['status'];
  readonly completedCount: number;
  readonly requiredCount: number;
}

/** Resolve the authored voxel target against its authoritative destruction progress. */
export function structureObjectivePresentation(
  generated: SortiePresentation,
  snapshot: SortieSnapshot,
): StructureObjectivePresentation | undefined {
  const objective = generated.mission.objectives.find((candidate) => candidate.type === 'destroy-structure');
  if (objective?.type !== 'destroy-structure') return undefined;
  const progress = snapshot.objectives.find(({ id }) => id === objective.id);
  return {
    objective,
    status: progress?.status ?? 'pending',
    completedCount: progress?.completedCount ?? 0,
    requiredCount: progress?.requiredCount ?? objective.requiredRemovedVoxels,
  };
}

/** Resolve the assigned objective against the live authoritative combat roster. */
export function fieldObjectivePresentation(
  generated: SortiePresentation,
  snapshot: SortieSnapshot,
): FieldObjectivePresentation | undefined {
  const assignment = generated.fieldObjective;
  if (!assignment) return undefined;
  const objective = generated.mission.objectives.find(({ id }) => id === assignment.objectiveId);
  if (objective?.type !== 'destroy') return undefined;
  const status = snapshot.objectives.find(({ id }) => id === assignment.objectiveId)?.status ?? 'pending';
  const liveTargets = snapshot.combat.threats.filter(
    ({ id, armor }) => armor > 0 && objective.targetIds.includes(id),
  );
  return { assignment, objective, status, liveTargets } as const;
}

function fieldTargetName(
  generated: SortiePresentation,
  assignment: NonNullable<SortiePresentation['fieldObjective']>,
  targetId: string,
): string {
  const equipment = generated.equipment?.[targetId];
  const equipmentName = equipment ? GROUND_EQUIPMENT_PRESENTATION[equipment].name : undefined;
  switch (assignment.kind) {
    case 'aircraft':
      return `Hostile ${enemyHelicopterName(generated.mission.seed)}`;
    case 'convoy':
      return equipmentName ? `Convoy · ${equipmentName}` : 'Convoy vehicle';
    case 'ground':
      return equipmentName ?? 'Assigned ground target';
    case 'sector':
      return equipmentName ? `Sector · ${equipmentName}` : 'Assigned sector target';
  }
}

/** Select the next required mission location for both HUD navigation and map emphasis. */
export function selectWaypoint(generated: SortiePresentation, snapshot: SortieSnapshot): SelectedWaypoint {
  const defense = generated.mission.objectives.find(({ type }) => type === 'defend');
  if (
    defense?.type === 'defend' &&
    snapshot.objectives.find(({ id }) => id === defense.id)?.status !== 'complete'
  ) {
    return {
      id: defense.targetId,
      kind: 'allied-target',
      name: defense.label,
      position: defense.targetPosition,
    };
  }
  const structure = generated.mission.objectives.find(
    (objective) =>
      objective.type === 'destroy-structure' &&
      snapshot.objectives.find(({ id }) => id === objective.id)?.status !== 'complete',
  );
  if (structure?.type === 'destroy-structure') {
    return {
      id: structure.structureId,
      kind: 'objective',
      name: structure.label,
      position: structure.targetPosition,
    };
  }
  const flight = snapshot.combat.flight.position;
  const operations = generated.mission.objectives.some(
    (objective) =>
      (objective.type === 'rescue' || objective.type === 'retrieve') &&
      objective.prerequisiteIds !== undefined,
  );
  const candidates: SelectedWaypoint[] = [];
  const distance = (position: Readonly<WorldVector3>): number =>
    Math.hypot(position.x - flight.x, position.z - flight.z);
  const fieldObjective = fieldObjectivePresentation(generated, snapshot);
  if (fieldObjective?.status !== 'complete') {
    const target = [...(fieldObjective?.liveTargets ?? [])].sort(
      (a, b) => distance(a.position) - distance(b.position) || a.id.localeCompare(b.id),
    )[0];
    if (target && fieldObjective) {
      return {
        id: target.id,
        kind: generated.equipment?.[target.id] ? 'defense' : 'air-defense',
        name: fieldTargetName(generated, fieldObjective.assignment, target.id),
        position: target.position,
      };
    }
  }
  const pendingScans = generated.mission.objectives
    .filter((objective) => objective.type === 'scan')
    .filter(
      (objective) =>
        snapshot.objectives.find(({ id }) => id === objective.id)?.status !== 'complete' &&
        isObjectiveAvailable(objective, snapshot.objectives),
    )
    .sort((a, b) => distance(a.targetPosition) - distance(b.targetPosition) || a.id.localeCompare(b.id));
  for (const objective of generated.mission.objectives) {
    if (snapshot.objectives.find(({ id }) => id === objective.id)?.status === 'complete') continue;
    if (!isObjectiveAvailable(objective, snapshot.objectives)) continue;
    if (objective.type === 'destroy') {
      const targets = [...snapshot.combat.threats]
        .filter(({ id, armor }) => armor > 0 && objective.targetIds.includes(id))
        .sort(
          (a, b) =>
            distance(a.position) - distance(b.position) || (operations ? a.id.localeCompare(b.id) : 0),
        );
      const target = targets[0];
      if (target) {
        const equipment = generated.equipment?.[target.id];
        const passiveLauncher = generated.combat.threats?.some(
          (threat) => threat.id === target.id && threat.attackProfile === 'passive',
        );
        candidates.push({
          id: target.id,
          kind: passiveLauncher ? 'launcher' : equipment ? 'defense' : 'air-defense',
          name: equipment ? GROUND_EQUIPMENT_PRESENTATION[equipment].name : 'Air defense',
          position: target.position,
        });
      }
    } else if (objective.type === 'rescue' || objective.type === 'retrieve') {
      candidates.push({
        id: objective.id,
        kind: 'objective',
        name: objective.label ?? (objective.type === 'rescue' ? 'Surveyor' : 'Field codes'),
        position: objective.pickupPosition,
      });
    }
    if (!operations && candidates[0]) return candidates[0];
  }
  const nearest = candidates.sort(
    (a, b) => distance(a.position) - distance(b.position) || a.id.localeCompare(b.id),
  )[0];
  if (nearest) return nearest;
  const scan = pendingScans[0];
  if (scan?.type === 'scan') {
    return {
      id: scan.id,
      kind: 'scan',
      name: scan.label,
      position: scan.targetPosition,
    };
  }
  return {
    id: 'extraction',
    kind: 'extraction',
    name: 'Extraction',
    position: generated.mission.extractionPosition,
  };
}
