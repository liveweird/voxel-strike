import type { SortieSnapshot } from '@voxel-strike/contracts';

import type { SortiePresentation } from './game/sortie-replay.js';

export const STRATEGIC_BATTERY_OBJECTIVE_ID = 'neutralize-missile-site';
export const STRATEGIC_BATTERY_TARGET_IDS = [
  'large-missile-site-sam',
  'large-missile-site-launcher',
] as const;
export const STRATEGIC_BATTERY_SITE_ID = 'large-missile-site';
export const STRATEGIC_BATTERY_RADAR_ID = 'large-missile-site-radar';
const STRATEGIC_BATTERY_ID_PREFIX = `${STRATEGIC_BATTERY_SITE_ID}-`;

export interface StrategicBatterySweepEvidence {
  readonly objectiveId: string | null;
  readonly targetIds: readonly string[];
  readonly authoredTargetIds: readonly string[];
  readonly disabledTargetIds: readonly string[];
  readonly installationIds: readonly string[];
  readonly structureIds: readonly string[];
}

/** Record the exact authored objective and final target state without widening generic sweep policy. */
export function strategicBatterySweepEvidence(
  generated: Pick<SortiePresentation, 'installations' | 'mission' | 'structures'>,
  snapshot: SortieSnapshot,
): StrategicBatterySweepEvidence {
  const objective = generated.mission.objectives.find(({ id }) => id === STRATEGIC_BATTERY_OBJECTIVE_ID);
  const targetIds = objective?.type === 'destroy' ? [...objective.targetIds] : [];
  const authoredTargets = snapshot.combat.threats.filter(({ id }) =>
    id.startsWith(STRATEGIC_BATTERY_ID_PREFIX),
  );
  return {
    objectiveId: objective?.id ?? null,
    targetIds,
    authoredTargetIds: authoredTargets.map(({ id }) => id).sort(),
    disabledTargetIds: authoredTargets
      .filter(({ armor }) => armor === 0)
      .map(({ id }) => id)
      .sort(),
    installationIds: (generated.installations ?? [])
      .filter(({ id }) => id === STRATEGIC_BATTERY_SITE_ID || id.startsWith(STRATEGIC_BATTERY_ID_PREFIX))
      .map(({ id }) => id)
      .sort(),
    structureIds: generated.structures
      .filter(({ id }) => id.startsWith(STRATEGIC_BATTERY_ID_PREFIX))
      .map(({ id }) => id)
      .sort(),
  };
}

export function validateStrategicBatterySweep(evidence: StrategicBatterySweepEvidence): string | undefined {
  if (evidence.objectiveId === null) {
    const orphanIds = [
      ...evidence.targetIds,
      ...evidence.authoredTargetIds,
      ...evidence.installationIds,
      ...evidence.structureIds,
    ];
    return orphanIds.length === 0
      ? undefined
      : `Strategic battery was partially omitted; orphan evidence: ${[...new Set(orphanIds)].sort().join(', ')}.`;
  }
  if (evidence.objectiveId !== STRATEGIC_BATTERY_OBJECTIVE_ID) {
    return `Strategic battery objective drifted: ${evidence.objectiveId}.`;
  }
  const actualTargets = [...evidence.targetIds].sort();
  const expectedTargets = [...STRATEGIC_BATTERY_TARGET_IDS].sort();
  if (
    actualTargets.length !== expectedTargets.length ||
    actualTargets.some((targetId, index) => targetId !== expectedTargets[index])
  ) {
    return `Strategic battery targets drifted: ${actualTargets.join(', ') || 'none'}.`;
  }
  const authoredTargets = [...evidence.authoredTargetIds].sort();
  if (
    authoredTargets.length !== expectedTargets.length ||
    authoredTargets.some((targetId, index) => targetId !== expectedTargets[index])
  ) {
    return `Strategic battery authored actors drifted: ${authoredTargets.join(', ') || 'none'}.`;
  }
  if (evidence.installationIds.length !== 1 || evidence.installationIds[0] !== STRATEGIC_BATTERY_SITE_ID) {
    return `Strategic battery site evidence drifted: ${evidence.installationIds.join(', ') || 'none'}.`;
  }
  if (!evidence.structureIds.includes(STRATEGIC_BATTERY_RADAR_ID)) {
    return `Strategic battery radar evidence missing: ${STRATEGIC_BATTERY_RADAR_ID}.`;
  }
  const disabled = new Set(evidence.disabledTargetIds);
  const active = expectedTargets.filter((targetId) => !disabled.has(targetId));
  return active.length > 0 ? `Strategic battery targets remained active: ${active.join(', ')}.` : undefined;
}
