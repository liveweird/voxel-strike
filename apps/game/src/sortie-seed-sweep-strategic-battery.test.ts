import type { SortieSnapshot } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import type { SortiePresentation } from './game/sortie-replay.js';
import {
  STRATEGIC_BATTERY_OBJECTIVE_ID,
  STRATEGIC_BATTERY_RADAR_ID,
  STRATEGIC_BATTERY_SITE_ID,
  STRATEGIC_BATTERY_TARGET_IDS,
  strategicBatterySweepEvidence,
  validateStrategicBatterySweep,
} from './sortie-seed-sweep-strategic-battery.js';

describe('strategic battery seed-sweep evidence', () => {
  it('reports the exact required objective and accepts both disabled targets', () => {
    const evidence = strategicBatterySweepEvidence(
      generated([...STRATEGIC_BATTERY_TARGET_IDS]),
      snapshot(0, 0),
    );

    expect(evidence).toEqual({
      objectiveId: STRATEGIC_BATTERY_OBJECTIVE_ID,
      targetIds: [...STRATEGIC_BATTERY_TARGET_IDS],
      authoredTargetIds: [...STRATEGIC_BATTERY_TARGET_IDS].sort(),
      disabledTargetIds: [...STRATEGIC_BATTERY_TARGET_IDS].sort(),
      installationIds: [STRATEGIC_BATTERY_SITE_ID],
      structureIds: [STRATEGIC_BATTERY_RADAR_ID],
    });
    expect(validateStrategicBatterySweep(evidence)).toBeUndefined();
  });

  it('reports either a missing required target or an active required target', () => {
    const drifted = strategicBatterySweepEvidence(
      generated([STRATEGIC_BATTERY_TARGET_IDS[0]]),
      snapshot(0, 0),
    );
    expect(validateStrategicBatterySweep(drifted)).toContain('targets drifted');

    const active = strategicBatterySweepEvidence(
      generated([...STRATEGIC_BATTERY_TARGET_IDS]),
      snapshot(0, 100),
    );
    expect(validateStrategicBatterySweep(active)).toBe(
      `Strategic battery targets remained active: ${STRATEGIC_BATTERY_TARGET_IDS[1]}.`,
    );
  });

  it('accepts a safe atomic omission with no objective, actors, site, or structures', () => {
    const evidence = strategicBatterySweepEvidence(generated(undefined, false), snapshot());
    expect(validateStrategicBatterySweep(evidence)).toBeUndefined();
  });

  it.each([
    ['actor', generated(undefined, false), snapshot(0)],
    ['site', generated(undefined, true), snapshot()],
    ['structure', generated(undefined, false, true), snapshot()],
  ])('rejects an orphan %s when the objective is omitted', (_kind, presentation, state) => {
    const evidence = strategicBatterySweepEvidence(presentation, state);
    expect(validateStrategicBatterySweep(evidence)).toContain('partially omitted');
  });

  it('rejects a partial emitted battery missing its launcher actor', () => {
    const evidence = strategicBatterySweepEvidence(generated([...STRATEGIC_BATTERY_TARGET_IDS]), snapshot(0));
    expect(validateStrategicBatterySweep(evidence)).toContain('authored actors drifted');
  });
});

function generated(
  targetIds: readonly string[] | undefined,
  withSite = targetIds !== undefined,
  withRadar = targetIds !== undefined,
): Pick<SortiePresentation, 'installations' | 'mission' | 'structures'> {
  return {
    mission: {
      objectives:
        targetIds === undefined
          ? []
          : [
              {
                id: STRATEGIC_BATTERY_OBJECTIVE_ID,
                type: 'destroy',
                targetIds,
              },
            ],
    },
    installations: withSite ? [{ id: STRATEGIC_BATTERY_SITE_ID }] : [],
    structures: withRadar ? [{ id: STRATEGIC_BATTERY_RADAR_ID }] : [],
  } as unknown as Pick<SortiePresentation, 'installations' | 'mission' | 'structures'>;
}

function snapshot(samArmor?: number, launcherArmor?: number): SortieSnapshot {
  return {
    combat: {
      threats: [
        ...(samArmor === undefined ? [] : [{ id: STRATEGIC_BATTERY_TARGET_IDS[0], armor: samArmor }]),
        ...(launcherArmor === undefined
          ? []
          : [{ id: STRATEGIC_BATTERY_TARGET_IDS[1], armor: launcherArmor }]),
      ],
    },
  } as unknown as SortieSnapshot;
}
