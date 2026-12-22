/// <reference types="node" />

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent.js';
import '@babylonjs/core/Physics/v2/physicsEngineComponent.js';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody.js';
import { PhysicsShapeBox } from '@babylonjs/core/Physics/v2/physicsShape.js';
import { Scene } from '@babylonjs/core/scene.js';
import HavokPhysics from '@babylonjs/havok';
import { CONTRACT_FORMAT_VERSION, type MaterialDefinition } from '@voxel-strike/contracts';
import {
  VoxelWorld,
  meshChunk,
  meshMergedSurface,
  type ChunkSize,
  type VoxelEdit,
  type VoxelSize,
} from '@voxel-strike/voxels';
import { afterEach, describe, expect, it } from 'vitest';

import { ChunkRenderer, type ChunkGeometrySource, type ColliderTopology } from './chunk-renderer';
import { ChunkResidency } from './game/chunk-residency';
import { SortieTerrain } from './game/sortie-terrain';

const ROCK = 1;
const require = createRequire(import.meta.url);
const havokWasmPath = require.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm');
const MATERIALS: readonly MaterialDefinition[] = [
  {
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: ROCK,
    key: 'rock',
    solid: true,
    blastResistance: 0,
    color: { r: 0.6, g: 0.5, b: 0.3, a: 1 },
  },
];

interface Fixture {
  engine: NullEngine;
  scene: Scene;
  renderer: ChunkRenderer;
  shadows: ShadowGenerator;
  world: VoxelWorld;
  source: ChunkGeometrySource;
}

const fixtures: Fixture[] = [];
const COLLIDER_CASES = [
  { topology: 'full', chunkSize: 16 },
  { topology: 'merged', chunkSize: 16 },
  { topology: 'full', chunkSize: 32 },
  { topology: 'merged', chunkSize: 32 },
] as const satisfies readonly { topology: ColliderTopology; chunkSize: ChunkSize }[];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) {
    fixture.renderer.dispose();
    fixture.scene.dispose();
    fixture.engine.dispose();
  }
});

describe('ChunkRenderer Havok colliders', () => {
  it('prepares paired geometry and controls Havok shapes independently in manual mode', async () => {
    const fixture = await createFixture('merged', 16, 1, 2, 'manual');
    fixture.renderer.rebuildAll(fixture.source);
    const physics = fixture.scene.getPhysicsEngine()!;
    const ray = () => physics.raycast(new Vector3(5.5, 4, 5.5), new Vector3(5.5, -2, 5.5));
    const visible = fixture.scene.getMeshByName('voxel-chunk-0,0,0');
    expect(visible).toBeInstanceOf(Mesh);
    expect(ray().hasHit).toBe(false);
    expect(fixture.renderer.activeColliderCount).toBe(0);
    expect(fixture.renderer.trackedCollisionGeometryBytes).toBeGreaterThan(0);
    expect(fixture.renderer.trackedActiveCollisionGeometryBytes).toBe(0);
    expect(fixture.renderer.getGeometryStats()).toMatchObject({
      activeColliderVertices: 0,
      activeColliderTriangles: 0,
      activeCollisionGeometryBytes: 0,
    });

    const activated = fixture.renderer.setChunkColliderActive('0,0,0', true);
    expect(activated.changed).toBe(true);
    expect(activated.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(fixture.renderer.setChunkColliderActive('0,0,0', true)).toEqual({
      changed: false,
      elapsedMs: 0,
    });
    expect(ray().hasHit).toBe(true);
    expect(fixture.renderer.activeColliderCount).toBe(1);
    expect(fixture.renderer.trackedActiveCollisionGeometryBytes).toBeGreaterThan(0);
    expect(fixture.renderer.getGeometryStats().activeColliderVertices).toBeGreaterThan(0);
    expect(fixture.scene.getMeshByName('voxel-chunk-0,0,0')).toBe(visible);

    const deactivated = fixture.renderer.setChunkColliderActive('0,0,0', false);
    expect(deactivated.changed).toBe(true);
    expect(ray().hasHit).toBe(false);
    expect(fixture.renderer.activeColliderCount).toBe(0);
    expect(fixture.scene.getMeshByName('voxel-chunk-0,0,0')).toBe(visible);

    // An inactive dirty rebuild refreshes the prepared collision surface without
    // installing a body or replacing the visible mesh identity.
    const edit = fixture.world.applyEdits([{ coordinate: { x: 5, y: 0, z: 5 }, materialId: 0 }]);
    for (const key of edit.dirtyChunks) fixture.renderer.rebuildChunk(fixture.source, key);
    expect(fixture.renderer.activeColliderCount).toBe(0);
    expect(fixture.scene.getMeshByName('voxel-chunk-0,0,0')).toBe(visible);
    fixture.renderer.setChunkColliderActive('0,0,0', true);
    expect(ray().hasHit).toBe(false);
    expect(physics.raycast(new Vector3(4.5, 4, 5.5), new Vector3(4.5, -2, 5.5)).hasHit).toBe(true);

    // Active dirty rebuilding replaces the current Havok surface synchronously.
    const restored = fixture.world.applyEdits([{ coordinate: { x: 5, y: 0, z: 5 }, materialId: ROCK }]);
    for (const key of restored.dirtyChunks) fixture.renderer.rebuildChunk(fixture.source, key);
    expect(ray().hasHit).toBe(true);
    expect(fixture.renderer.activeColliderCount).toBe(1);
  });

  it('remembers an active request across an empty rebuild and clears it on eviction', async () => {
    const fixture = await createFixture('merged', 16, 1, 1, 'manual');
    fixture.renderer.rebuildAll(fixture.source);
    fixture.renderer.setChunkColliderActive('0,0,0', true);
    const edits: VoxelEdit[] = [];
    for (let z = 0; z < 16; z += 1) {
      for (let x = 0; x < 16; x += 1) edits.push({ coordinate: { x, y: 0, z }, materialId: 0 });
    }
    for (const key of fixture.world.applyEdits(edits).dirtyChunks) {
      fixture.renderer.rebuildChunk(fixture.source, key);
    }
    expect(fixture.renderer.residentMeshCount).toBe(0);
    expect(fixture.renderer.activeColliderCount).toBe(0);
    expect(fixture.renderer.setChunkColliderActive('0,0,0', false)).toEqual({
      changed: false,
      elapsedMs: 0,
    });
    expect(fixture.renderer.setChunkColliderActive('0,0,0', true)).toEqual({
      changed: false,
      elapsedMs: 0,
    });

    const restored = fixture.world.applyEdits([{ coordinate: { x: 4, y: 0, z: 4 }, materialId: ROCK }]);
    for (const key of restored.dirtyChunks) fixture.renderer.rebuildChunk(fixture.source, key);
    expect(fixture.renderer.activeColliderCount).toBe(1);
    expect(
      fixture.scene.getPhysicsEngine()!.raycast(new Vector3(4.5, 4, 4.5), new Vector3(4.5, -2, 4.5)).hasHit,
    ).toBe(true);

    fixture.renderer.removeChunk('0,0,0');
    fixture.renderer.rebuildChunk(fixture.source, '0,0,0');
    expect(fixture.renderer.activeColliderCount).toBe(0);
  });

  it('shares visible geometry with manually activated full-topology colliders', async () => {
    const fixture = await createFixture('full', 16, 1, 1, 'manual');
    fixture.renderer.rebuildAll(fixture.source);
    const stats = fixture.renderer.getGeometryStats();
    expect(stats.colliderVertices).toBe(stats.renderVertices);
    expect(stats.activeColliderVertices).toBe(0);
    expect(fixture.renderer.trackedCollisionGeometryBytes).toBe(0);
    fixture.renderer.setChunkColliderActive('0,0,0', true);
    expect(fixture.renderer.getGeometryStats().activeColliderVertices).toBe(stats.renderVertices);
    expect(fixture.renderer.trackedActiveCollisionGeometryBytes).toBe(0);
    expect(fixture.scene.getMeshByName('voxel-collider-0,0,0')).toBeNull();
    expect(
      fixture.scene.getPhysicsEngine()!.raycast(new Vector3(4.5, 4, 4.5), new Vector3(4.5, -2, 4.5)).hasHit,
    ).toBe(true);
  });

  it.each(COLLIDER_CASES)(
    'raycasts surfaces and rebuilt holes with $topology topology at chunk size $chunkSize',
    async ({ topology, chunkSize }) => {
      const fixture = await createFixture(topology, chunkSize);
      fixture.renderer.rebuildAll(fixture.source);
      const physics = fixture.scene.getPhysicsEngine();
      if (!physics) throw new Error('Physics engine was not initialized.');

      const initialStats = fixture.renderer.getGeometryStats();
      const renderQuads = 2 * (2 * chunkSize * chunkSize + 3 * chunkSize);
      expect(initialStats.renderVertices).toBe(renderQuads * 4);
      expect(initialStats.renderTriangles).toBe(renderQuads * 2);
      if (topology === 'merged') {
        // Five rectangles per chunk: top, bottom, both Z edges and the outer X edge.
        expect(initialStats.colliderVertices).toBe(10 * 4);
        expect(initialStats.colliderTriangles).toBe(10 * 2);
        expect(initialStats.collisionGeometryBytes).toBe(720);
      } else {
        expect(initialStats.colliderVertices).toBe(initialStats.renderVertices);
        expect(initialStats.colliderTriangles).toBe(initialStats.renderTriangles);
        expect(initialStats.collisionGeometryBytes).toBe(0);
      }

      const center = Math.floor(chunkSize / 2);
      const above = physics.raycast(
        new Vector3(center + 0.5, 6, center + 0.5),
        new Vector3(center + 0.5, -2, center + 0.5),
      );
      expect(above.hasHit).toBe(true);
      expect(above.hitPointWorld.y).toBeCloseTo(1, 4);
      expect(above.hitNormalWorld.y).toBeGreaterThan(0.9);

      // The closed voxel mesh authors a separate bottom face, so a ray from below
      // reaches that face and reports its outward (downward) winding normal.
      const below = physics.raycast(
        new Vector3(center + 0.5, -2, center + 0.5),
        new Vector3(center + 0.5, 6, center + 0.5),
      );
      expect(below.hasHit).toBe(true);
      expect(below.hitPointWorld.y).toBeCloseTo(0, 4);
      expect(below.hitNormalWorld.y).toBeLessThan(-0.9);

      const side = physics.raycast(new Vector3(-2, 0.5, center + 0.5), new Vector3(3, 0.5, center + 0.5));
      expect(side.hasHit).toBe(true);
      expect(side.hitPointWorld.x).toBeCloseTo(0, 4);

      const edit = fixture.world.applyEdits([{ coordinate: { x: center, y: 0, z: center }, materialId: 0 }]);
      expect(edit.changedVoxelCount).toBe(1);
      for (const key of edit.dirtyChunks) fixture.renderer.rebuildChunk(fixture.source, key);

      const hole = physics.raycast(
        new Vector3(center + 0.5, 6, center + 0.5),
        new Vector3(center + 0.5, -2, center + 0.5),
      );
      expect(hole.hasHit).toBe(false);
      const neighbor = physics.raycast(
        new Vector3(center - 0.5, 6, center + 0.5),
        new Vector3(center - 0.5, -2, center + 0.5),
      );
      expect(neighbor.hasHit).toBe(true);
      expect(neighbor.hitPointWorld.y).toBeCloseTo(1, 4);
      const visible = fixture.scene.getMeshByName('voxel-chunk-0,0,0');
      expect(visible).toBeInstanceOf(Mesh);
      const expectedVisual = fixture.source.meshChunk('0,0,0');
      expect(Array.from(visible?.getVerticesData('position') ?? [])).toEqual(
        Array.from(expectedVisual.positions),
      );
      expect(Array.from(visible?.getIndices() ?? [])).toEqual(Array.from(expectedVisual.indices));
      expect(Array.from(visible?.getVerticesData(VertexBuffer.ColorKind) ?? [])).toEqual(
        Array.from(expectedVisual.colors),
      );
      if (topology === 'merged') {
        const collision = fixture.scene.getMeshByName('voxel-collider-0,0,0');
        expect(collision).toBeInstanceOf(Mesh);
        expect(collision?.isVisible).toBe(false);
        expect(collision?.isPickable).toBe(false);
        expect(collision?.receiveShadows).toBe(false);
        expect(fixture.shadows.getShadowMap()?.renderList).not.toContain(collision);
        expect(fixture.renderer.trackedCollisionGeometryBytes).toBeGreaterThan(0);
        const stats = fixture.renderer.getGeometryStats();
        expect(stats.colliderVertices).toBeLessThan(stats.renderVertices);
        expect(stats.colliderTriangles).toBeLessThan(stats.renderTriangles);
        expect(stats.collisionGeometryBytes).toBe(fixture.renderer.trackedCollisionGeometryBytes);
      } else {
        expect(fixture.scene.getMeshByName('voxel-collider-0,0,0')).toBeNull();
        expect(fixture.renderer.trackedCollisionGeometryBytes).toBe(0);
        const stats = fixture.renderer.getGeometryStats();
        expect(stats.colliderVertices).toBe(stats.renderVertices);
        expect(stats.colliderTriangles).toBe(stats.renderTriangles);
      }
    },
  );

  it.each([0.5, 0.25] as const)(
    'preserves physical scale and rebuilt seam holes at voxel size %s',
    async (size) => {
      const fixture = await createFixture('merged', 32, size);
      fixture.renderer.rebuildAll(fixture.source);
      const physics = fixture.scene.getPhysicsEngine()!;
      const seam = 32 * size;
      const z = 12.5 * size;
      const ray = (x: number) => physics.raycast(new Vector3(x, 3, z), new Vector3(x, -1, z));
      expect(ray(seam - size / 2).hitPointWorld.y).toBeCloseTo(size, 4);
      expect(ray(seam + size / 2).hitPointWorld.y).toBeCloseTo(size, 4);
      const edit = fixture.world.applyEdits([{ coordinate: { x: 31, y: 0, z: 12 }, materialId: 0 }]);
      for (const key of edit.dirtyChunks) fixture.renderer.rebuildChunk(fixture.source, key);
      expect(ray(seam - size / 2).hasHit).toBe(false);
      expect(ray(seam + size / 2).hasHit).toBe(true);
      expect(ray(seam + size / 2).hitPointWorld.y).toBeCloseTo(size, 4);
      const expected = fixture.source.meshChunk('1,0,0');
      expect(Math.max(...Array.from(expected.positions).filter((_, index) => index % 3 === 0))).toBe(
        64 * size,
      );
    },
  );

  it.each(COLLIDER_CASES)(
    'settles across a seam and falls after support removal with $topology topology at size $chunkSize',
    async ({ topology, chunkSize }) => {
      const fixture = await createFixture(topology, chunkSize);
      fixture.renderer.rebuildAll(fixture.source);
      const node = new TransformNode('test-fragment', fixture.scene);
      const center = Math.floor(chunkSize / 2);
      node.position.set(chunkSize - 0.1, 5, center + 0.5);
      node.rotationQuaternion = Quaternion.Identity();
      const body = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, fixture.scene);
      const shape = new PhysicsShapeBox(
        Vector3.Zero(),
        Quaternion.Identity(),
        new Vector3(0.72, 0.72, 0.72),
        fixture.scene,
      );
      body.shape = shape;
      body.setMassProperties({ mass: 0.55 });
      try {
        stepPhysics(fixture.scene, 180);
        expect(node.position.y).toBeGreaterThan(1.3);
        expect(node.position.y).toBeLessThan(1.5);
        expect(node.position.x).toBeGreaterThan(chunkSize - 0.5);
        expect(node.position.x).toBeLessThan(chunkSize + 0.3);

        const edits: VoxelEdit[] = [];
        for (let z = center - 1; z <= center + 1; z += 1) {
          for (let x = chunkSize - 2; x <= chunkSize + 1; x += 1) {
            edits.push({ coordinate: { x, y: 0, z }, materialId: 0 });
          }
        }
        const removed = fixture.world.applyEdits(edits);
        expect(removed.dirtyChunks).toEqual(expect.arrayContaining(['0,0,0', '1,0,0']));
        for (const key of removed.dirtyChunks) fixture.renderer.rebuildChunk(fixture.source, key);
        body.setLinearVelocity(Vector3.Zero());
        stepPhysics(fixture.scene, 90);
        expect(node.position.y).toBeLessThan(-2);
      } finally {
        body.dispose();
        shape.dispose();
        node.dispose();
      }
    },
  );

  it.each(COLLIDER_CASES)(
    'disposes repeated rebuilds with $topology topology at chunk size $chunkSize',
    async ({ topology, chunkSize }) => {
      const fixture = await createFixture(topology, chunkSize);
      fixture.renderer.rebuildAll(fixture.source);
      const physics = fixture.scene.getPhysicsEngine();
      if (!physics) throw new Error('Physics engine was not initialized.');

      const replacedVisible = fixture.scene.getMeshByName('voxel-chunk-0,0,0');
      const replacedCollision = fixture.scene.getMeshByName('voxel-collider-0,0,0');
      fixture.renderer.rebuildAll(fixture.source);
      expect(replacedVisible?.isDisposed()).toBe(true);
      if (topology === 'merged') expect(replacedCollision?.isDisposed()).toBe(true);
      else expect(replacedCollision).toBeNull();

      if (topology === 'merged') {
        const visibleBefore = fixture.scene.getMeshByName('voxel-chunk-0,0,0');
        expect(() =>
          fixture.renderer.rebuildChunk(
            { getChunks: fixture.source.getChunks, meshChunk: fixture.source.meshChunk },
            '0,0,0',
          ),
        ).toThrow(/meshCollisionChunk/);
        expect(visibleBefore?.isDisposed()).toBe(false);
        expect(physics.raycast(new Vector3(4.5, 4, 4.5), new Vector3(4.5, -2, 4.5)).hasHit).toBe(true);
      }

      for (let index = 0; index < 5; index += 1) {
        const materialId = index % 2 === 0 ? 0 : ROCK;
        const edit = fixture.world.applyEdits([{ coordinate: { x: 5, y: 0, z: 5 }, materialId }]);
        for (const key of edit.dirtyChunks) {
          const visibleBefore = fixture.scene.getMeshByName(`voxel-chunk-${key}`);
          const bodyBefore = visibleBefore?.physicsBody;
          const collisionBefore = fixture.scene.getMeshByName(`voxel-collider-${key}`);
          fixture.renderer.rebuildChunk(fixture.source, key);
          expect(fixture.scene.getMeshByName(`voxel-chunk-${key}`)).toBe(visibleBefore);
          expect(visibleBefore?.physicsBody).toBe(bodyBefore);
          if (topology === 'merged') {
            expect(collisionBefore?.isDisposed()).toBe(true);
            expect(fixture.scene.getMeshByName(`voxel-collider-${key}`)).not.toBe(collisionBefore);
          }
        }
        expect(fixture.scene.meshes).toHaveLength(topology === 'merged' ? 4 : 2);
        const ray = physics.raycast(new Vector3(5.5, 4, 5.5), new Vector3(5.5, -2, 5.5));
        expect(ray.hasHit).toBe(materialId === ROCK);
      }

      if (topology === 'merged') {
        fixture.renderer.rebuildChunk(
          {
            getChunks: fixture.source.getChunks,
            meshChunk: fixture.source.meshChunk,
            meshCollisionChunk: () => ({ positions: new Float32Array(), indices: new Uint32Array() }),
          },
          '0,0,0',
        );
        expect(fixture.scene.getMeshByName('voxel-chunk-0,0,0')).toBeInstanceOf(Mesh);
        expect(fixture.scene.getMeshByName('voxel-collider-0,0,0')).toBeNull();
        expect(physics.raycast(new Vector3(4.5, 4, 4.5), new Vector3(4.5, -2, 4.5)).hasHit).toBe(false);
        fixture.renderer.rebuildChunk(fixture.source, '0,0,0');
        expect(physics.raycast(new Vector3(4.5, 4, 4.5), new Vector3(4.5, -2, 4.5)).hasHit).toBe(true);
      }

      const visibleBeforeEmpty = fixture.scene.getMeshByName('voxel-chunk-0,0,0');
      const clearChunk: VoxelEdit[] = [];
      for (let z = 0; z < chunkSize; z += 1) {
        for (let x = 0; x < chunkSize; x += 1) {
          clearChunk.push({ coordinate: { x, y: 0, z }, materialId: 0 });
        }
      }
      for (const key of fixture.world.applyEdits(clearChunk).dirtyChunks) {
        fixture.renderer.rebuildChunk(fixture.source, key);
      }
      expect(visibleBeforeEmpty?.isDisposed()).toBe(true);
      expect(fixture.scene.getMeshByName('voxel-chunk-0,0,0')).toBeNull();
      expect(fixture.scene.getMeshByName('voxel-collider-0,0,0')).toBeNull();
      expect(physics.raycast(new Vector3(4.5, 4, 4.5), new Vector3(4.5, -2, 4.5)).hasHit).toBe(false);
      const restored = fixture.world.applyEdits([{ coordinate: { x: 4, y: 0, z: 4 }, materialId: ROCK }]);
      for (const key of restored.dirtyChunks) fixture.renderer.rebuildChunk(fixture.source, key);
      const recreated = fixture.scene.getMeshByName('voxel-chunk-0,0,0');
      expect(recreated).toBeInstanceOf(Mesh);
      expect(recreated).not.toBe(visibleBeforeEmpty);
      expect(physics.raycast(new Vector3(4.5, 4, 4.5), new Vector3(4.5, -2, 4.5)).hasHit).toBe(true);

      fixture.renderer.dispose();
      expect(physics.raycast(new Vector3(4.5, 4, 4.5), new Vector3(4.5, -2, 4.5)).hasHit).toBe(false);
      expect(fixture.scene.getMeshByName('voxel-collider-0,0,0')).toBeNull();
      expect(fixture.renderer.trackedCollisionGeometryBytes).toBe(0);
    },
  );
  it.each([0.5, 0.25] as const)(
    'reenters edited terrain and retains real Havok support across residency changes at %s-unit voxels',
    async (size) => {
      const fixture = await createFixture('merged', 32, size, 8);
      const terrain = new SortieTerrain(fixture.world, []);
      const edge = 32 * size;
      const residency = new ChunkResidency(terrain, fixture.renderer, {
        width: edge * 8,
        height: 4 * size,
        depth: edge,
        chunkWidth: edge,
      });
      const point = (x: number, z = 2 * size) => ({ minX: x, maxX: x, minZ: z, maxZ: z });
      const physics = fixture.scene.getPhysicsEngine()!;
      const z = 2.5 * size;
      const ray = (x: number) => physics.raycast(new Vector3(x, 4, z), new Vector3(x, -2, z));
      const terrainHit = (x: number) => terrain.traceTerrain({ x, y: 4, z }, { x, y: -2, z });
      residency.sync(point(edge - size), [], true);
      expect(fixture.renderer.residentMeshCount).toBe(2);
      const left = 2 * edge - size / 2;
      const right = 2 * edge + size / 2;
      expect(ray(left).hasHit).toBe(true);
      expect(ray(right).hasHit).toBe(false);
      expect(terrainHit(right)).toBeDefined();
      const edit = terrain.destroyTerrain({
        center: { x: 2 * edge, y: size / 2, z },
        radius: size,
        strength: 1,
      });
      expect(edit.dirtyChunks).toEqual(expect.arrayContaining(['1,0,0', '2,0,0']));
      residency.rebuildDirty(new Set(edit.dirtyChunks));
      expect(ray(left).hasHit).toBe(false);
      expect(terrainHit(right)).toBeUndefined();
      expect(residency.getDiagnostics().totalSkippedDirtyChunks).toBeGreaterThan(0);
      // A fresh camera admission must use the edited occupancy on both sides of the seam.
      residency.sync(point(right), []);
      expect(ray(right).hasHit).toBe(false);
      expect(ray(right + 3 * size).hasHit).toBe(true);
      const initialVisible = fixture.scene.getMeshByName('voxel-chunk-0,0,0')!;
      const initialCollider = fixture.scene.getMeshByName('voxel-collider-0,0,0')!;
      residency.sync(point(edge * 7.5), [point(edge * 0.5)]);
      // A retained fragment region protects its colliders even when the camera moves away.
      expect(ray(edge * 0.5).hasHit).toBe(true);
      expect(initialVisible.isDisposed()).toBe(false);
      residency.sync(point(edge * 7.5), []);
      expect(ray(edge * 0.5).hasHit).toBe(false);
      expect(initialVisible.isDisposed()).toBe(true);
      expect(initialCollider.isDisposed()).toBe(true);
      expect(fixture.shadows.getShadowMap()?.renderList).not.toContain(initialVisible);
      fixture.renderer.removeChunk('0,0,0'); // Already evicted, safe no-op.
      residency.sync(point(edge - size), []);
      expect(ray(edge * 0.5).hasHit).toBe(true);
      expect(ray(left).hasHit).toBe(false);
      expect(fixture.scene.getMeshByName('voxel-chunk-0,0,0')).not.toBe(initialVisible);
      expect(terrain.meshChunkPair('1,0,0')?.render).toEqual(terrain.meshChunk('1,0,0'));
      expect(terrain.meshChunkPair('1,0,0')?.collision).toEqual(terrain.meshCollisionChunk('1,0,0'));
      expect(fixture.renderer.residentMeshCount).toBeLessThan(8);
      fixture.renderer.dispose();
      expect(fixture.scene.meshes).toHaveLength(0);
      expect(fixture.renderer.trackedGeometryBytes).toBe(0);
      expect(fixture.renderer.trackedCollisionGeometryBytes).toBe(0);
    },
  );
});

async function createFixture(
  topology: ColliderTopology,
  chunkSize: ChunkSize,
  voxelSize: VoxelSize = 1,
  columns = 2,
  colliderActivation: 'eager' | 'manual' = 'eager',
): Promise<Fixture> {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const wasmBinary = new Uint8Array(await readFile(havokWasmPath)).buffer;
  const havok = await HavokPhysics({ wasmBinary });
  scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
  const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
  const shadows = new ShadowGenerator(32, light);
  const material = new StandardMaterial('terrain', scene);
  const renderer = new ChunkRenderer(scene, material, shadows, {
    physicsColliders: true,
    colliderTopology: topology,
    colliderActivation,
  });
  const world = new VoxelWorld({
    dimensions: { x: chunkSize * columns, y: 4, z: chunkSize },
    materials: MATERIALS,
    chunkSize,
    voxelSize,
  });
  const edits: VoxelEdit[] = [];
  for (let z = 0; z < world.dimensions.z; z += 1) {
    for (let x = 0; x < world.dimensions.x; x += 1) {
      edits.push({ coordinate: { x, y: 0, z }, materialId: ROCK });
    }
  }
  world.applyEdits(edits);
  const source: ChunkGeometrySource = {
    getChunks: () => world.getChunks(),
    meshChunk: (key) => {
      const snapshot = world.captureMeshSnapshot(key);
      if (!snapshot) throw new Error(`Missing mesh snapshot for chunk ${key}.`);
      return meshChunk(snapshot);
    },
    meshCollisionChunk: (key) => {
      const snapshot = world.captureMeshSnapshot(key);
      if (!snapshot) throw new Error(`Missing collision snapshot for chunk ${key}.`);
      return meshMergedSurface(snapshot);
    },
  };
  const fixture = { engine, scene, renderer, shadows, world, source };
  fixtures.push(fixture);
  return fixture;
}

function stepPhysics(scene: Scene, ticks: number): void {
  const physics = scene.getPhysicsEngine();
  if (!physics) throw new Error('Physics engine was not initialized.');
  for (let tick = 0; tick < ticks; tick += 1) physics._step(1 / 60);
}
