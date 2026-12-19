import type { RgbaColor } from '@voxel-strike/contracts';
import type { RemovedVoxel } from '@voxel-strike/voxels';
import { describe, expect, it, vi } from 'vitest';

import { selectDebrisFragments } from './debris-fragments.js';

const COLORS: Readonly<Record<number, Readonly<RgbaColor>>> = {
  1: { r: 0.74, g: 0.48, b: 0.22, a: 1 },
  2: { r: 0.38, g: 0.31, b: 0.24, a: 1 },
  3: { r: 0.48, g: 0.49, b: 0.44, a: 1 },
  4: { r: 0.27, g: 0.34, b: 0.29, a: 1 },
};

describe('selectDebrisFragments', () => {
  it('retains authored colors and voxel-center positions for every selected material', () => {
    const removed = [1, 2, 3, 4].map((materialId, x) => voxel(x, materialId));

    expect(selectDebrisFragments(removed, 300, color)).toEqual([
      { x: 0.5, y: 1.5, z: 2.5, color: COLORS[1] },
      { x: 1.5, y: 1.5, z: 2.5, color: COLORS[2] },
      { x: 2.5, y: 1.5, z: 2.5, color: COLORS[3] },
      { x: 3.5, y: 1.5, z: 2.5, color: COLORS[4] },
    ]);
  });

  it('launches fine fragments from physical voxel centers', () => {
    expect(selectDebrisFragments([voxel(20, 1)], 300, color, 0.25)).toEqual([
      { x: 5.125, y: 0.375, z: 0.625, color: COLORS[1] },
    ]);
  });

  it('samples a large removal evenly and resolves colors only for launched bodies', () => {
    const removed = Array.from({ length: 10 }, (_, x) => voxel(x, (x % 4) + 1));
    const lookup = vi.fn(color);

    const selected = selectDebrisFragments(removed, 4, lookup);

    expect(selected.map(({ x }) => x)).toEqual([0.5, 2.5, 5.5, 7.5]);
    expect(lookup).toHaveBeenCalledTimes(4);
    expect(lookup.mock.calls.map(([materialId]) => materialId)).toEqual([1, 3, 2, 4]);
  });

  it('returns no fragments for a zero budget and rejects invalid budgets', () => {
    const lookup = vi.fn(color);
    expect(selectDebrisFragments([voxel(0, 1)], 0, lookup)).toEqual([]);
    expect(lookup).not.toHaveBeenCalled();
    expect(() => selectDebrisFragments([], -1, color)).toThrow(/nonnegative integer/);
    expect(() => selectDebrisFragments([], 1.5, color)).toThrow(/nonnegative integer/);
  });
});

function color(materialId: number): Readonly<RgbaColor> {
  const value = COLORS[materialId];
  if (!value) throw new Error(`Unknown material ${materialId}.`);
  return value;
}

function voxel(x: number, materialId: number): RemovedVoxel {
  return { coordinate: { x, y: 1, z: 2 }, materialId };
}
