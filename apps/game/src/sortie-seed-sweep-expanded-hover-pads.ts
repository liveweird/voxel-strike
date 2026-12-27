import type { WorldVector3 } from '@voxel-strike/contracts';

import type { SortiePresentation } from './game/sortie-replay.js';

export const EXPANDED_WIDE_HOVER_PAD_OBJECTIVE_IDS = [
  'rescue-airfield-crew',
  'retrieve-base-intelligence',
] as const;
const ALLOWED_EXPANDED_HOVER_PAD_RADII = new Set([3.5, 9.25]);

export interface ExpandedWideHoverPadSweepEvidence {
  readonly objectiveId: string;
  readonly position: Readonly<WorldVector3>;
  readonly radius: number;
}

/** Record the generated landmark coordinates rather than assuming fixture-specific pad positions. */
export function expandedWideHoverPadSweepEvidence(
  generated: Pick<SortiePresentation, 'landmarks'>,
  objectiveIds: readonly string[] = EXPANDED_WIDE_HOVER_PAD_OBJECTIVE_IDS,
): readonly ExpandedWideHoverPadSweepEvidence[] {
  const expected = new Set(objectiveIds);
  return generated.landmarks
    .filter(
      (landmark): landmark is typeof landmark & { readonly objectiveId: string } =>
        landmark.objectiveId !== undefined && expected.has(landmark.objectiveId),
    )
    .map(({ objectiveId, position, radius }) => ({ objectiveId, position, radius }))
    .sort((left, right) => left.objectiveId.localeCompare(right.objectiveId));
}

export function validateExpandedWideHoverPadSweep(
  generated: Pick<SortiePresentation, 'mission'>,
  evidence: readonly ExpandedWideHoverPadSweepEvidence[],
  objectiveIds: readonly string[] = EXPANDED_WIDE_HOVER_PAD_OBJECTIVE_IDS,
): string | undefined {
  const actualIds = evidence.map(({ objectiveId }) => objectiveId).sort();
  const expectedIds = [...objectiveIds].sort();
  if (
    actualIds.length !== expectedIds.length ||
    actualIds.some((objectiveId, index) => objectiveId !== expectedIds[index])
  ) {
    return `Expanded hover pad objectives drifted: ${actualIds.join(', ') || 'none'}.`;
  }
  for (const objectiveId of expectedIds) {
    const objective = generated.mission.objectives.find(({ id }) => id === objectiveId);
    const pad = evidence.find((candidate) => candidate.objectiveId === objectiveId)!;
    if (objective?.type !== 'rescue' && objective?.type !== 'retrieve') {
      return `Expanded hover pad mission objective missing: ${objectiveId}.`;
    }
    if (!samePosition(objective.pickupPosition, pad.position)) {
      return `Expanded hover pad position drifted from objective ${objectiveId}.`;
    }
    if (!ALLOWED_EXPANDED_HOVER_PAD_RADII.has(pad.radius)) {
      return `Expanded hover pad radius drifted for ${objectiveId}: ${pad.radius}.`;
    }
  }
  return undefined;
}

function samePosition(left: Readonly<WorldVector3>, right: Readonly<WorldVector3>): boolean {
  return left.x === right.x && left.y === right.y && left.z === right.z;
}
