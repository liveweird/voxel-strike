import type { ObjectiveProgress, SortieSnapshot } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { scanObjectiveProgressText } from './sortie-hud';
import type { SortiePresentation } from './sortie-replay';
import { selectWaypoint } from './waypoint-presentation';

describe('reconnaissance presentation', () => {
  it('navigates to the nearest pending observation and advances after capture', () => {
    const generated = reconnaissancePresentation();
    const initial = reconnaissanceSnapshot([
      progress('scan-west', 'pending', 'out-of-range'),
      progress('scan-east', 'pending', 'out-of-range'),
    ]);

    expect(selectWaypoint(generated, initial)).toEqual({
      id: 'scan-west',
      kind: 'scan',
      name: 'Survey western approach',
      position: { x: 24, y: 3, z: 20 },
    });

    const afterCapture = reconnaissanceSnapshot([
      progress('scan-west', 'complete', 'captured', 120),
      progress('scan-east', 'pending', 'ready'),
    ]);
    expect(selectWaypoint(generated, afterCapture)).toMatchObject({
      id: 'scan-east',
      kind: 'scan',
      name: 'Survey eastern approach',
    });
  });

  it('describes acquisition, obstruction, completion and subject loss in text', () => {
    expect(scanObjectiveProgressText(progress('scan', 'pending', 'ready'))).toBe('Hold E to scan');
    expect(scanObjectiveProgressText(progress('scan', 'pending', 'obstructed'))).toBe('Obstructed');
    expect(scanObjectiveProgressText(progress('scan', 'pending', 'scanning', 54))).toBe('45%');
    expect(scanObjectiveProgressText(progress('scan', 'pending', 'obstructed', 54))).toBe('45% · Obstructed');
    expect(scanObjectiveProgressText(progress('scan', 'complete', 'captured', 120))).toBe('Captured');
    expect(scanObjectiveProgressText(progress('scan', 'pending', 'lost'))).toBe('Subject lost');
  });
});

function progress(
  id: string,
  status: ObjectiveProgress['status'],
  scanState: NonNullable<ObjectiveProgress['scanState']>,
  interactionTicks = 0,
): ObjectiveProgress {
  return {
    id,
    type: 'scan',
    status,
    completedCount: status === 'complete' ? 1 : 0,
    requiredCount: 1,
    interactionTicks,
    requiredInteractionTicks: 120,
    scanState,
  };
}

function reconnaissancePresentation(): SortiePresentation {
  return {
    mission: {
      seed: 32,
      worldSize: { x: 100, y: 20, z: 100 },
      extractionPosition: { x: 5, y: 2, z: 5 },
      objectives: [
        {
          id: 'scan-west',
          type: 'scan',
          label: 'Survey western approach',
          targetPosition: { x: 24, y: 3, z: 20 },
          requiredScanTicks: 120,
          maximumRange: 36,
          framingRadius: 2,
        },
        {
          id: 'scan-east',
          type: 'scan',
          label: 'Survey eastern approach',
          targetPosition: { x: 75, y: 3, z: 74 },
          requiredScanTicks: 120,
          maximumRange: 36,
          framingRadius: 2,
        },
      ],
    },
    combat: { threats: [] },
  } as unknown as SortiePresentation;
}

function reconnaissanceSnapshot(objectives: readonly ObjectiveProgress[]): SortieSnapshot {
  return {
    objectives,
    combat: {
      flight: { position: { x: 20, y: 6, z: 20 } },
      threats: [],
      supplies: [],
    },
  } as unknown as SortieSnapshot;
}
