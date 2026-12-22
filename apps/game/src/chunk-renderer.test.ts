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
  it('keeps full topology as the default and reports visible geometry independently', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(32, light);
    const material = new StandardMaterial('terrain', scene);
    const renderer = new ChunkRenderer(scene, material, shadows);
    const source: ChunkGeometrySource = { getChunks: () => ['0,0,0'], meshChunk: () => topFace };
    try {
      const timing = renderer.rebuildChunk(source, '0,0,0');
      const mesh = scene.getMeshByName('voxel-chunk-0,0,0');
      expect(mesh).toBeInstanceOf(Mesh);
      if (!(mesh instanceof Mesh)) throw new Error('Voxel chunk mesh was not created');
      expect(mesh.sideOrientation).toBe(Material.CounterClockWiseSideOrientation);
      expect(Array.from(mesh?.getVerticesData(VertexBuffer.NormalKind)?.slice(0, 3) ?? [])).toEqual([
        0, 1, 0,
      ]);
      expect(Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? [])).toEqual(
        Array.from(topFace.positions),
      );
      expect(Array.from(mesh.getIndices() ?? [])).toEqual(Array.from(topFace.indices));
      expect(Array.from(mesh.getVerticesData(VertexBuffer.ColorKind) ?? [])).toEqual(
        Array.from(topFace.colors),
      );
      expect(mesh.getVerticesData(VertexBuffer.UVKind)).toBeNull();
      expect(timing.collisionGeometryMs).toBe(0);
      expect(renderer.getGeometryStats()).toEqual({
        renderVertices: 4,
        renderTriangles: 2,
        colliderVertices: 0,
        colliderTriangles: 0,
        activeColliderVertices: 0,
        activeColliderTriangles: 0,
        collisionGeometryBytes: 0,
        activeCollisionGeometryBytes: 0,
      });
      expect(renderer.trackedCollisionGeometryBytes).toBe(0);
      renderer.rebuildChunk(source, '0,0,0');
      expect(mesh?.isDisposed()).toBe(false);
      expect(scene.getMeshByName('voxel-chunk-0,0,0')).toBe(mesh);
      expect(scene.meshes).toHaveLength(1);
      expect(renderer.trackedGeometryBytes).toBeGreaterThan(0);
      renderer.dispose();
      expect(scene.meshes).toHaveLength(0);
      expect(renderer.trackedGeometryBytes).toBe(0);
      expect(renderer.trackedCollisionGeometryBytes).toBe(0);
      expect(renderer.getGeometryStats()).toEqual({
        renderVertices: 0,
        renderTriangles: 0,
        colliderVertices: 0,
        colliderTriangles: 0,
        activeColliderVertices: 0,
        activeColliderTriangles: 0,
        collisionGeometryBytes: 0,
        activeCollisionGeometryBytes: 0,
      });
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('does not request merged collision geometry while physics is disabled', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(32, light);
    const material = new StandardMaterial('terrain', scene);
    const renderer = new ChunkRenderer(scene, material, shadows, { colliderTopology: 'merged' });
    let collisionRequests = 0;
    const source: ChunkGeometrySource = {
      getChunks: () => ['0,0,0'],
      meshChunk: () => topFace,
      meshCollisionChunk: () => {
        collisionRequests += 1;
        return { positions: topFace.positions, indices: topFace.indices };
      },
    };
    try {
      const timing = renderer.rebuildChunk(source, '0,0,0');
      expect(collisionRequests).toBe(0);
      expect(timing.collisionGeometryMs).toBe(0);
      expect(scene.meshes).toHaveLength(1);
    } finally {
      renderer.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('uploads opt-in world-space texture coordinates and accounts for their storage', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(32, light);
    const material = new StandardMaterial('terrain', scene);
    const renderer = new ChunkRenderer(scene, material, shadows, {
      terrainTextureWorldScale: 2,
    });
    const source: ChunkGeometrySource = { getChunks: () => ['0,0,0'], meshChunk: () => topFace };
    try {
      renderer.rebuildChunk(source, '0,0,0');
      const mesh = scene.getMeshByName('voxel-chunk-0,0,0');
      expect(mesh).toBeInstanceOf(Mesh);
      expect(Array.from(mesh?.getVerticesData(VertexBuffer.UVKind) ?? [])).toEqual([
        0, 0.5, 0.5, 0.5, 0.5, 0, 0, 0,
      ]);
      expect(renderer.trackedGeometryBytes).toBe(216);
    } finally {
      renderer.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
