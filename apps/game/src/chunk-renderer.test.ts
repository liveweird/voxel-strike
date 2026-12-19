import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import { ChunkRenderer, type ChunkGeometrySource } from './chunk-renderer';

const topFace = {
  positions: new Float32Array([0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0]),
  indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  colors: new Float32Array(16).fill(1),
};

describe('ChunkRenderer', () => {
  it('uses the core outward face orientation and releases replaced meshes', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(32, light);
    const material = new StandardMaterial('terrain', scene);
    const renderer = new ChunkRenderer(scene, material, shadows);
    const source: ChunkGeometrySource = { getChunks: () => ['0,0,0'], meshChunk: () => topFace };
    try {
      renderer.rebuildAll(source);
      const mesh = scene.getMeshByName('voxel-chunk-0,0,0');
      expect(mesh).toBeInstanceOf(Mesh);
      if (!(mesh instanceof Mesh)) throw new Error('Voxel chunk mesh was not created');
      expect(mesh.sideOrientation).toBe(Material.CounterClockWiseSideOrientation);
      expect(Array.from(mesh?.getVerticesData(VertexBuffer.NormalKind)?.slice(0, 3) ?? [])).toEqual([
        0, 1, 0,
      ]);
      renderer.rebuildChunk(source, '0,0,0');
      expect(mesh?.isDisposed()).toBe(true);
      expect(scene.meshes).toHaveLength(1);
      expect(renderer.trackedGeometryBytes).toBeGreaterThan(0);
      renderer.dispose();
      expect(scene.meshes).toHaveLength(0);
      expect(renderer.trackedGeometryBytes).toBe(0);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
