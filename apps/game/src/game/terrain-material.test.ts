import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import {
  createTerrainGrainTexture,
  generateTerrainGrainTextureData,
  TERRAIN_GRAIN_TEXTURE_SIZE,
} from './terrain-material';

describe('terrain grain texture', () => {
  it('generates deterministic subtle grayscale data with continuous tile edges', () => {
    const first = generateTerrainGrainTextureData();
    const second = generateTerrainGrainTextureData();
    const values: number[] = [];
    let largestEdgeStep = 0;
    for (let y = 0; y < TERRAIN_GRAIN_TEXTURE_SIZE; y += 1) {
      for (let x = 0; x < TERRAIN_GRAIN_TEXTURE_SIZE; x += 1) {
        const offset = (y * TERRAIN_GRAIN_TEXTURE_SIZE + x) * 4;
        values.push(first[offset]!);
        expect(first[offset + 1]).toBe(first[offset]);
        expect(first[offset + 2]).toBe(first[offset]);
        expect(first[offset + 3]).toBe(255);
      }
      const rowStart = y * TERRAIN_GRAIN_TEXTURE_SIZE * 4;
      const rowEnd = rowStart + (TERRAIN_GRAIN_TEXTURE_SIZE - 1) * 4;
      largestEdgeStep = Math.max(largestEdgeStep, Math.abs(first[rowStart]! - first[rowEnd]!));
    }
    for (let x = 0; x < TERRAIN_GRAIN_TEXTURE_SIZE; x += 1) {
      const columnStart = x * 4;
      const columnEnd = ((TERRAIN_GRAIN_TEXTURE_SIZE - 1) * TERRAIN_GRAIN_TEXTURE_SIZE + x) * 4;
      largestEdgeStep = Math.max(largestEdgeStep, Math.abs(first[columnStart]! - first[columnEnd]!));
    }

    expect(first).toEqual(second);
    expect(first).toHaveLength(TERRAIN_GRAIN_TEXTURE_SIZE ** 2 * 4);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(224);
    expect(Math.max(...values)).toBeLessThanOrEqual(255);
    expect(new Set(values).size).toBeGreaterThan(8);
    expect(largestEdgeStep).toBeLessThanOrEqual(9);
  });

  it('configures repeat wrapping and trilinear mipmap sampling', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const texture = createTerrainGrainTexture(scene);
      expect(texture.getSize()).toEqual({
        width: TERRAIN_GRAIN_TEXTURE_SIZE,
        height: TERRAIN_GRAIN_TEXTURE_SIZE,
      });
      expect(texture.noMipmap).toBe(false);
      expect(texture.wrapU).toBe(Texture.WRAP_ADDRESSMODE);
      expect(texture.wrapV).toBe(Texture.WRAP_ADDRESSMODE);
      expect(texture.anisotropicFilteringLevel).toBe(4);
      expect(texture.getInternalTexture()?.samplingMode).toBe(Texture.TRILINEAR_SAMPLINGMODE);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
