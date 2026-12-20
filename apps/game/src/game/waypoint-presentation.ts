import type { SortieSnapshot, WorldVector3 } from '@voxel-strike/contracts';

import type { SortiePresentation } from './sortie-replay';
import { GROUND_EQUIPMENT_PRESENTATION } from './equipment-presentation';

export type WaypointKind = 'air-defense' | 'defense' | 'objective' | 'extraction';

export interface SelectedWaypoint {
  readonly id: string;
  readonly kind: WaypointKind;
  readonly name: string;
  readonly position: Readonly<WorldVector3>;
}

/** Select the next required mission location for both HUD navigation and map emphasis. */
export function selectWaypoint(generated: SortiePresentation, snapshot: SortieSnapshot): SelectedWaypoint {
  const flight = snapshot.combat.flight.position;
  for (const objective of generated.mission.objectives) {
    if (snapshot.objectives.find(({ id }) => id === objective.id)?.status === 'complete') continue;
    if (objective.type === 'destroy') {
      const targets = [...snapshot.combat.threats]
        .filter(({ id, armor }) => armor > 0 && objective.targetIds.includes(id))
        .sort(
          (a, b) =>
            Math.hypot(a.position.x - flight.x, a.position.z - flight.z) -
            Math.hypot(b.position.x - flight.x, b.position.z - flight.z),
        );
      if (targets[0]) {
        const equipment = generated.equipment?.[targets[0].id];
        return {
          id: targets[0].id,
          kind: equipment ? 'defense' : 'air-defense',
          name: equipment ? GROUND_EQUIPMENT_PRESENTATION[equipment].name : 'Air defense',
          position: targets[0].position,
        };
      }
    } else {
      return {
        id: objective.id,
        kind: 'objective',
        name: objective.type === 'rescue' ? 'Surveyor' : 'Field codes',
        position: objective.pickupPosition,
      };
    }
  }
  return {
    id: 'extraction',
    kind: 'extraction',
    name: 'Extraction',
    position: generated.mission.extractionPosition,
  };
}
