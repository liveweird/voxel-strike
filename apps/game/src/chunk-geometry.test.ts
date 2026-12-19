import { describe, expect, it } from 'vitest';

import { shadeVoxelColors } from './chunk-geometry';

describe('terrain vertex shading', () => {
  it('uses one tint across a merged quad without mutating its authored colors', () => {
    const colors = new Float32Array([
      0.75, 0.5, 0.25, 1, 0.75, 0.5, 0.25, 1, 0.75, 0.5, 0.25, 1, 0.75, 0.5, 0.25, 1,
    ]);
    const mesh = {
      positions: new Float32Array([0, 4, 0, 32, 4, 0, 32, 4, 24, 0, 4, 24]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      colors,
    };
    const normals = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);

    const shaded = shadeVoxelColors(mesh, normals);

    expect(Array.from(shaded.slice(0, 4))).toEqual(Array.from(shaded.slice(4, 8)));
    expect(Array.from(shaded.slice(0, 4))).toEqual(Array.from(shaded.slice(8, 12)));
    expect(Array.from(shaded.slice(0, 4))).toEqual(Array.from(shaded.slice(12, 16)));
    expect(shaded[3]).toBe(1);
    expect(Array.from(colors)).toEqual([
      0.75, 0.5, 0.25, 1, 0.75, 0.5, 0.25, 1, 0.75, 0.5, 0.25, 1, 0.75, 0.5, 0.25, 1,
    ]);
  });

  it('keeps coplanar faces coherent across greedy partitions', () => {
    const mesh = {
      positions: new Float32Array([0, 1, 0, 8, 1, 0, 8, 1, 4, 0, 1, 4, 8, 1, 0, 9, 1, 0, 9, 1, 4, 8, 1, 4]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]),
      colors: new Float32Array([
        0.7, 0.55, 0.32, 1, 0.7, 0.55, 0.32, 1, 0.7, 0.55, 0.32, 1, 0.7, 0.55, 0.32, 1, 0.7, 0.55, 0.32, 1,
        0.7, 0.55, 0.32, 1, 0.7, 0.55, 0.32, 1, 0.7, 0.55, 0.32, 1,
      ]),
    };
    const normals = new Float32Array([
      0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
    ]);

    const shaded = shadeVoxelColors(mesh, normals);

    expect(Array.from(shaded.slice(0, 4))).toEqual(Array.from(shaded.slice(16, 20)));
  });

  it('retains directional contrast between upward and vertical faces', () => {
    const mesh = {
      positions: new Float32Array([0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]),
      colors: new Float32Array(32).fill(1),
    };
    const normals = new Float32Array([
      0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
    ]);

    const shaded = shadeVoxelColors(mesh, normals);

    expect(shaded[0]).toBeGreaterThan(shaded[16]!);
  });
});
