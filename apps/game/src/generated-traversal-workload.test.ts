import { describe, expect, it } from 'vitest';
import {
  createGeneratedTraversalPhases,
  GENERATED_TRAVERSAL_MINIMUM_STEP,
  GENERATED_TRAVERSAL_STEP,
  summarizeGeneratedTraversalPath,
  traversalWorkloadId,
} from './generated-traversal-workload';

describe('generated terrain traversal workload', () => {
  const airfield = { x: 83, y: 7, z: 95 };
  const base = { x: 184, y: 8, z: 135 };

  it('extends the diagonal at the same physical speed and distinguishes the experimental workload', () => {
    const near = createGeneratedTraversalPhases(airfield, base, 256);
    const far = createGeneratedTraversalPhases({ x: 383, y: 8, z: 395 }, base, 512);
    expect(near[1]?.positions.at(-1)).toEqual({ x: 232, y: 17, z: 232 });
    expect(far[1]?.positions.at(-1)).toEqual({ x: 488, y: 17, z: 488 });
    expect(far[1]?.positions.length).toBe(1160);
    expect(traversalWorkloadId(256)).toBe('expanded-terrain-traversal-v1');
    expect(traversalWorkloadId(512)).toBe('large-terrain-traversal-v1');
    expect(traversalWorkloadId(1024)).toBe('desert-scale-1024-terrain-traversal-v1');
    expect(() => traversalWorkloadId(2048)).toThrow(RangeError);
  });

  it('measures the full 512- and 1024-unit paths at the same physical sample spacing', () => {
    const near = summarizeGeneratedTraversalPath(createGeneratedTraversalPhases(airfield, base, 512));
    const far = summarizeGeneratedTraversalPath(createGeneratedTraversalPhases(airfield, base, 1024));
    expect(near[0]?.distance).toBe(0);
    expect(near[1]?.distance).toBeCloseTo(464 * Math.SQRT2);
    expect(far[1]).toMatchObject({ frameCount: 2440, to: { x: 1000, y: 17, z: 1000 } });
    expect(far[1]?.distance).toBeCloseTo(976 * Math.SQRT2);
    expect(far[3]).toMatchObject({ blast: airfield, distance: 0 });
    expect(far[5]).toMatchObject({ blast: base, distance: 0 });
  });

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

  it('supports an explicit stress sampling step without changing the default workload', () => {
    const defaultPhases = createGeneratedTraversalPhases(airfield, base);
    const stressPhases = createGeneratedTraversalPhases(airfield, base, 256, 2);
    expect(defaultPhases[1]?.positions).toHaveLength(520);
    expect(stressPhases[1]?.positions).toHaveLength(104);
    expect(stressPhases[1]?.positions.at(-1)).toEqual({ x: 232, y: 17, z: 232 });
    expect(() =>
      createGeneratedTraversalPhases(airfield, base, 256, GENERATED_TRAVERSAL_MINIMUM_STEP / 2),
    ).toThrow(RangeError);
    expect(() => createGeneratedTraversalPhases(airfield, base, 256, Number.NaN)).toThrow(RangeError);
  });
});
