import { describe, expect, it } from 'vitest';

import type { SortiePresentation } from './game/sortie-replay.js';
import {
  EXPANDED_WIDE_HOVER_PAD_OBJECTIVE_IDS,
  expandedWideHoverPadSweepEvidence,
  validateExpandedWideHoverPadSweep,
} from './sortie-seed-sweep-expanded-hover-pads.js';

describe('Expanded wide hover pad sweep evidence', () => {
  it('reports and validates actual authored pickup coordinates and radii', () => {
    const generated = presentation();
    const evidence = expandedWideHoverPadSweepEvidence(generated);
    expect(evidence).toEqual([
      { objectiveId: 'rescue-airfield-crew', position: { x: 41, y: 5, z: 83 }, radius: 9.25 },
      {
        objectiveId: 'retrieve-base-intelligence',
        position: { x: 202, y: 4.5, z: 174 },
        radius: 9.25,
      },
    ]);
    expect(validateExpandedWideHoverPadSweep(generated, evidence)).toBeUndefined();
  });

  it.each([
    ['one omitted site', 3.5, 9.25],
    ['both omitted sites', 3.5, 3.5],
  ] as const)('accepts exact legacy fallback radii for %s', (_case, rescueRadius, retrieveRadius) => {
    const generated = presentation();
    const [rescue, retrieve] = expandedWideHoverPadSweepEvidence(generated);
    expect(
      validateExpandedWideHoverPadSweep(generated, [
        { ...rescue!, radius: rescueRadius },
        { ...retrieve!, radius: retrieveRadius },
      ]),
    ).toBeUndefined();
  });

  it('rejects missing pads, objective-position drift and radius drift', () => {
    const generated = presentation();
    const evidence = expandedWideHoverPadSweepEvidence(generated);
    expect(validateExpandedWideHoverPadSweep(generated, evidence.slice(1))).toContain('objectives drifted');
    expect(
      validateExpandedWideHoverPadSweep(generated, [
        { ...evidence[0]!, position: { ...evidence[0]!.position, x: 42 } },
        evidence[1]!,
      ]),
    ).toContain('position drifted');
    expect(
      validateExpandedWideHoverPadSweep(generated, [{ ...evidence[0]!, radius: 5 }, evidence[1]!]),
    ).toContain('radius drifted');
  });
});

function presentation(): Pick<SortiePresentation, 'landmarks' | 'mission'> {
  const rescuePosition = { x: 41, y: 5, z: 83 };
  const retrievePosition = { x: 202, y: 4.5, z: 174 };
  return {
    mission: {
      objectives: [
        {
          id: EXPANDED_WIDE_HOVER_PAD_OBJECTIVE_IDS[0],
          type: 'rescue',
          pickupPosition: rescuePosition,
        },
        {
          id: EXPANDED_WIDE_HOVER_PAD_OBJECTIVE_IDS[1],
          type: 'retrieve',
          pickupPosition: retrievePosition,
        },
      ],
    },
    landmarks: [
      {
        id: 'rescue-landmark',
        objectiveId: EXPANDED_WIDE_HOVER_PAD_OBJECTIVE_IDS[0],
        position: rescuePosition,
        radius: 9.25,
      },
      {
        id: 'retrieve-landmark',
        objectiveId: EXPANDED_WIDE_HOVER_PAD_OBJECTIVE_IDS[1],
        position: retrievePosition,
        radius: 9.25,
      },
      { id: 'unrelated', objectiveId: 'destroy-camp', position: { x: 1, y: 2, z: 3 }, radius: 4 },
    ],
  } as unknown as Pick<SortiePresentation, 'landmarks' | 'mission'>;
}
