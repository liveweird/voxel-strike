import type { SortieSnapshot, WorldVector3 } from '@voxel-strike/contracts';
import { isObjectiveAvailable } from '@voxel-strike/simulation';

import type { SortiePresentation } from './sortie-replay';
import { GROUND_EQUIPMENT_PRESENTATION } from './equipment-presentation';

export type WaypointKind = 'air-defense' | 'defense' | 'launcher' | 'objective' | 'extraction';

export interface SelectedWaypoint {
  readonly id: string;
  readonly kind: WaypointKind;
  readonly name: string;
  readonly position: Readonly<WorldVector3>;
}

/** Select the next required mission location for both HUD navigation and map emphasis. */
export function selectWaypoint(generated: SortiePresentation, snapshot: SortieSnapshot): SelectedWaypoint {
  const flight = snapshot.combat.flight.position;
  const operations = generated.mission.objectives.some(
    (objective) => objective.type !== 'destroy' && objective.prerequisiteIds !== undefined,
  );
  const candidates: SelectedWaypoint[] = [];
  const distance = (position: Readonly<WorldVector3>): number =>
    Math.hypot(position.x - flight.x, position.z - flight.z);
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
    } else {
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
  return {
    id: 'extraction',
    kind: 'extraction',
    name: 'Extraction',
    position: generated.mission.extractionPosition,
  };
}
