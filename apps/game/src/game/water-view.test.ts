import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';
import { CONTRACT_FORMAT_VERSION, type FlightSnapshot } from '@voxel-strike/contracts';

import {
  buildWaterGeometry,
  createWaterView,
  generateWaterTextureData,
  waterWashState,
} from './water-view.js';

const flight = {
  formatVersion: CONTRACT_FORMAT_VERSION,
  tick: 0,
  playerId: 'player',
  position: { x: 8, y: 7, z: 12 },
  velocity: { x: 0, y: 0, z: 0 },
  yawRadians: 0,
  aimRadians: 0,
  hoverActive: true,
} as const satisfies FlightSnapshot;

describe('water geometry', () => {
  it('merges row spans into upward-facing textured quads at the water level', () => {
    const geometry = buildWaterGeometry({
      id: 'river',
      kind: 'river',
      level: 3,
      spans: [
        { z: 8, minX: 2, maxX: 7 },
        { z: 9, minX: 3, maxX: 8 },
      ],
    });
    expect(geometry.positions).toHaveLength(96);
    expect(geometry.indices).toHaveLength(108);
    expect(geometry.uvs).toHaveLength(64);
    expect(geometry.colors).toHaveLength(128);
    for (let index = 0; index < geometry.normals.length; index += 3) {
      expect(Array.from(geometry.normals.slice(index, index + 3))).toEqual([0, 1, 0]);
    }
    expect(geometry.positions[1]).toBeCloseTo(3.035);
  });

  it('rejects malformed or empty row spans', () => {
    expect(() =>
      buildWaterGeometry({
        id: 'bad-lake',
        kind: 'lake',
        level: 2,
        spans: [{ z: 1, minX: 5, maxX: 5 }],
      }),
    ).toThrow('invalid row span');
  });
});

describe('water texture', () => {
  it('creates a deterministic bounded cyan field without changing the fixed resource size', () => {
    const first = generateWaterTextureData();
    const second = generateWaterTextureData();
    expect(first).toEqual(second);
    expect(first).toHaveLength(96 * 96 * 4);
    const red = Array.from({ length: 96 * 96 }, (_, index) => first[index * 4]!);
    const green = Array.from({ length: 96 * 96 }, (_, index) => first[index * 4 + 1]!);
    expect(Math.min(...red)).toBeGreaterThanOrEqual(128);
    expect(Math.max(...red)).toBeLessThanOrEqual(168);
    expect(Math.min(...green)).toBeGreaterThanOrEqual(184);
    expect(Math.max(...green)).toBeLessThanOrEqual(224);
  });
});

describe('water rotor wash', () => {
  it('appears only during low active hover above visible water', () => {
    expect(waterWashState({ flight, waterSurfaceY: 3, active: true })).toMatchObject({ visible: true });
    expect(waterWashState({ flight, waterSurfaceY: undefined, active: true })).toEqual({
      visible: false,
      radius: 0,
      alpha: 0,
    });
    expect(
      waterWashState({ flight: { ...flight, hoverActive: false }, waterSurfaceY: 3, active: true }),
    ).toMatchObject({ visible: false });
    expect(
      waterWashState({
        flight: { ...flight, position: { x: 8, y: 12, z: 12 } },
        waterSurfaceY: 3,
        active: true,
      }),
    ).toMatchObject({ visible: false });
  });
});

describe('water scene lifecycle', () => {
  it('creates one non-pickable surface per body and releases all owned resources', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const empty = createWaterView(scene);
      expect(empty.diagnostics()).toEqual({
        bodyCount: 0,
        meshCount: 0,
        surfaceVertices: 0,
        surfaceIndices: 0,
        surfaceVertexBufferBytes: 0,
        surfaceIndexBufferBytes: 0,
        surfaceGeometryBytes: 0,
      });
      const water = createWaterView(scene, [
        { id: 'river', kind: 'river', level: 3, spans: [{ z: 8, minX: 2, maxX: 7 }] },
        { id: 'lake', kind: 'lake', level: 2, spans: [{ z: 12, minX: 9, maxX: 15 }] },
      ]);
      const surfaces = scene.meshes.filter(
        ({ name }) => name.startsWith('water-') && name !== 'water-rotor-ripple',
      );
      expect(surfaces).toHaveLength(2);
      expect(surfaces.every(({ isPickable, checkCollisions }) => !isPickable && !checkCollisions)).toBe(true);
      expect(
        surfaces.every(({ renderingGroupId, alphaIndex }) => renderingGroupId === 0 && alphaIndex === 20),
      ).toBe(true);
      expect(surfaces[0]?.getVerticesData(VertexBuffer.UVKind)).toHaveLength(32);
      expect(surfaces[0]?.getVerticesData(VertexBuffer.ColorKind)).toHaveLength(64);
      expect(surfaces[0]?.material).toBeInstanceOf(StandardMaterial);
      expect((surfaces[0]?.material as StandardMaterial).needDepthPrePass).toBe(true);
      expect((surfaces[0]?.material as StandardMaterial).backFaceCulling).toBe(false);
      expect((surfaces[0]?.material as StandardMaterial).emissiveColor.g).toBeGreaterThan(0.15);
      expect(water.diagnostics()).toEqual({
        bodyCount: 2,
        meshCount: 2,
        surfaceVertices: 32,
        surfaceIndices: 108,
        surfaceVertexBufferBytes: 1_536,
        surfaceIndexBufferBytes: 432,
        surfaceGeometryBytes: 1_968,
      });

      water.update({ flight, waterSurfaceY: 3, active: true }, 1 / 60);
      expect(scene.getMeshByName('water-rotor-ripple')?.isEnabled()).toBe(true);
      water.reset();
      expect(scene.getMeshByName('water-rotor-ripple')?.isEnabled()).toBe(false);
      water.dispose();
      expect(water.diagnostics()).toEqual({
        bodyCount: 0,
        meshCount: 0,
        surfaceVertices: 0,
        surfaceIndices: 0,
        surfaceVertexBufferBytes: 0,
        surfaceIndexBufferBytes: 0,
        surfaceGeometryBytes: 0,
      });
      expect(scene.meshes).toHaveLength(0);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
