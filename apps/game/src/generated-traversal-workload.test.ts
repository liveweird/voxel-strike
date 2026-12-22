import { describe, expect, it } from 'vitest';
import { createGeneratedTraversalPhases, GENERATED_TRAVERSAL_STEP } from './generated-traversal-workload';

describe('generated terrain traversal workload', () => {
  const airfield = { x: 83, y: 7, z: 95 };
  const base = { x: 184, y: 8, z: 135 };

  it('pins repeatable ordered camera samples, paths and blast centers', () => {
    const phases = createGeneratedTraversalPhases(airfield, base);
    expect(phases).toEqual(createGeneratedTraversalPhases(airfield, base));
    expect(phases.filter(({ blast }) => blast)).toEqual([
      expect.objectContaining({ id: 'cold-first-blast', blast: airfield }),
      expect.objectContaining({ id: 'second-blast', blast: base }),
    ]);
    const positions = phases.flatMap(({ positions }) => positions);
    for (let i = 1; i < positions.length; i += 1) {
      const a = positions[i - 1]!;
      const b = positions[i]!;
      expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z))).toBeLessThanOrEqual(
        GENERATED_TRAVERSAL_STEP + 1e-10,
      );
    }
    expect(positions.at(-1)).toEqual({ ...airfield, y: airfield.y + 9 });
  });
});
