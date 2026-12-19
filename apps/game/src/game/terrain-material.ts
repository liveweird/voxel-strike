import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene.js';

export const TERRAIN_GRAIN_TEXTURE_SIZE = 64;
export const TERRAIN_TEXTURE_WORLD_SCALE = 12;

function periodicHash(x: number, y: number, period: number, seed: number): number {
  const wrappedX = ((x % period) + period) % period;
  const wrappedY = ((y % period) + period) % period;
  let value = (wrappedX * 374_761_393 + wrappedY * 668_265_263 + seed * 69_069) >>> 0;
  value = (value ^ (value >>> 13)) >>> 0;
  value = Math.imul(value, 1_274_126_177) >>> 0;
  return ((value ^ (value >>> 16)) >>> 0) / 0xffff_ffff;
}

function smoothstep(value: number): number {
  return value * value * (3 - 2 * value);
}

function periodicValueNoise(x: number, y: number, period: number, seed: number): number {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const blendX = smoothstep(x - cellX);
  const blendY = smoothstep(y - cellY);
  const top =
    periodicHash(cellX, cellY, period, seed) * (1 - blendX) +
    periodicHash(cellX + 1, cellY, period, seed) * blendX;
  const bottom =
    periodicHash(cellX, cellY + 1, period, seed) * (1 - blendX) +
    periodicHash(cellX + 1, cellY + 1, period, seed) * blendX;
  return top * (1 - blendY) + bottom * blendY;
}

/** Builds a small deterministic, tileable grayscale surface without asset loading. */
export function generateTerrainGrainTextureData(): Uint8Array {
  const size = TERRAIN_GRAIN_TEXTURE_SIZE;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const octave1 = periodicValueNoise((x / size) * 4, (y / size) * 4, 4, 17);
      const octave2 = periodicValueNoise((x / size) * 8, (y / size) * 8, 8, 41);
      const octave3 = periodicValueNoise((x / size) * 16, (y / size) * 16, 16, 73);
      const noise = octave1 * 0.55 + octave2 * 0.3 + octave3 * 0.15;
      const value = Math.round(224 + noise * 31);
      const offset = (y * size + x) * 4;
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  return data;
}

/** Creates the subtle repeating terrain grain used by gameplay terrain materials. */
export function createTerrainGrainTexture(scene: Scene): RawTexture {
  const texture = RawTexture.CreateRGBATexture(
    generateTerrainGrainTextureData(),
    TERRAIN_GRAIN_TEXTURE_SIZE,
    TERRAIN_GRAIN_TEXTURE_SIZE,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  texture.name = 'desert-terrain-grain';
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 4;
  return texture;
}
