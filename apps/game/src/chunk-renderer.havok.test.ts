/// <reference types="node" />

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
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
import { VoxelWorld, meshChunk, type VoxelEdit } from '@voxel-strike/voxels';
import { afterEach, describe, expect, it } from 'vitest';

import { ChunkRenderer, type ChunkGeometrySource } from './chunk-renderer';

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
  world: VoxelWorld;
  source: ChunkGeometrySource;
}

const fixtures: Fixture[] = [];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) {
    fixture.renderer.dispose();
    fixture.scene.dispose();
    fixture.engine.dispose();
  }
});

describe('ChunkRenderer Havok colliders', () => {
  it('raycasts the committed top and side surfaces and opens a rebuilt hole', async () => {
    const fixture = await createFixture();
    fixture.renderer.rebuildAll(fixture.source);
    const physics = fixture.scene.getPhysicsEngine();
    if (!physics) throw new Error('Physics engine was not initialized.');

    const above = physics.raycast(new Vector3(8.5, 6, 8.5), new Vector3(8.5, -2, 8.5));
    expect(above.hasHit).toBe(true);
    expect(above.hitPointWorld.y).toBeCloseTo(1, 4);
    expect(above.hitNormalWorld.y).toBeGreaterThan(0.9);

    // The closed voxel mesh authors a separate bottom face, so a ray from below
    // reaches that face and reports its outward (downward) winding normal.
    const below = physics.raycast(new Vector3(8.5, -2, 8.5), new Vector3(8.5, 6, 8.5));
    expect(below.hasHit).toBe(true);
    expect(below.hitPointWorld.y).toBeCloseTo(0, 4);
    expect(below.hitNormalWorld.y).toBeLessThan(-0.9);

    const side = physics.raycast(new Vector3(-2, 0.5, 8.5), new Vector3(3, 0.5, 8.5));
    expect(side.hasHit).toBe(true);
    expect(side.hitPointWorld.x).toBeCloseTo(0, 4);

    const edit = fixture.world.applyEdits([{ coordinate: { x: 8, y: 0, z: 8 }, materialId: 0 }]);
    expect(edit.changedVoxelCount).toBe(1);
    for (const key of edit.dirtyChunks) fixture.renderer.rebuildChunk(fixture.source, key);

    const hole = physics.raycast(new Vector3(8.5, 6, 8.5), new Vector3(8.5, -2, 8.5));
    expect(hole.hasHit).toBe(false);
    const neighbor = physics.raycast(new Vector3(7.5, 6, 8.5), new Vector3(7.5, -2, 8.5));
    expect(neighbor.hasHit).toBe(true);
    expect(neighbor.hitPointWorld.y).toBeCloseTo(1, 4);
  });

  it('settles a fragment across a chunk seam, then falls after support is rebuilt away', async () => {
    const fixture = await createFixture();
    fixture.renderer.rebuildAll(fixture.source);
    const node = new TransformNode('test-fragment', fixture.scene);
    node.position.set(15.9, 5, 8.5);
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
      expect(node.position.x).toBeGreaterThan(15.5);
      expect(node.position.x).toBeLessThan(16.3);

      const edits: VoxelEdit[] = [];
      for (let z = 7; z <= 9; z += 1) {
        for (let x = 14; x <= 17; x += 1) {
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
  });

  it('disposes replaced collider shapes during repeated rebuilds', async () => {
    const fixture = await createFixture();
    fixture.renderer.rebuildAll(fixture.source);
    const physics = fixture.scene.getPhysicsEngine();
    if (!physics) throw new Error('Physics engine was not initialized.');

    for (let index = 0; index < 5; index += 1) {
      const materialId = index % 2 === 0 ? 0 : ROCK;
      const edit = fixture.world.applyEdits([{ coordinate: { x: 5, y: 0, z: 5 }, materialId }]);
      for (const key of edit.dirtyChunks) fixture.renderer.rebuildChunk(fixture.source, key);
      const ray = physics.raycast(new Vector3(5.5, 4, 5.5), new Vector3(5.5, -2, 5.5));
      expect(ray.hasHit).toBe(materialId === ROCK);
    }

    fixture.renderer.dispose();
    expect(physics.raycast(new Vector3(4.5, 4, 4.5), new Vector3(4.5, -2, 4.5)).hasHit).toBe(false);
  });
});

async function createFixture(): Promise<Fixture> {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const wasmBinary = new Uint8Array(await readFile(havokWasmPath)).buffer;
  const havok = await HavokPhysics({ wasmBinary });
  scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
  const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
  const shadows = new ShadowGenerator(32, light);
  const material = new StandardMaterial('terrain', scene);
  const renderer = new ChunkRenderer(scene, material, shadows, { physicsColliders: true });
  const world = new VoxelWorld({
    dimensions: { x: 32, y: 4, z: 16 },
    materials: MATERIALS,
    chunkSize: 16,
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
  };
  const fixture = { engine, scene, renderer, world, source };
  fixtures.push(fixture);
  return fixture;
}

function stepPhysics(scene: Scene, ticks: number): void {
  const physics = scene.getPhysicsEngine();
  if (!physics) throw new Error('Physics engine was not initialized.');
  for (let tick = 0; tick < ticks; tick += 1) physics._step(1 / 60);
}
