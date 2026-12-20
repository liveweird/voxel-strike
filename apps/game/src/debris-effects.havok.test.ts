/// <reference types="node" />

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { GPUParticleSystem } from '@babylonjs/core/Particles/gpuParticleSystem.js';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent.js';
import '@babylonjs/core/Physics/v2/physicsEngineComponent.js';
import { Scene } from '@babylonjs/core/scene.js';
import HavokPhysics from '@babylonjs/havok';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DebrisEffects, type DebrisDustStyle } from './debris-effects.js';

const require = createRequire(import.meta.url);
const havokWasmPath = require.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm');
const fixtures: Fixture[] = [];

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', TestCanvas);
  vi.stubGlobal('window', {
    setTimeout,
    clearTimeout,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
});

interface Fixture {
  engine: NullEngine;
  scene: Scene;
  debris: DebrisEffects;
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) {
    fixture.debris.dispose();
    fixture.scene.dispose();
    fixture.engine.dispose();
  }
  vi.unstubAllGlobals();
});

describe('DebrisEffects material colors', () => {
  it('reuses one bounded color buffer across body growth, ring reuse and reset', async () => {
    const fixture = await createFixture(true);
    const { debris, scene } = fixture;
    const mesh = scene.getMeshByName('fragment-instances');
    expect(mesh).toBeInstanceOf(Mesh);
    if (!(mesh instanceof Mesh)) throw new Error('Fragment instance mesh was not created.');
    expect(mesh.material).toBeInstanceOf(StandardMaterial);
    if (!(mesh.material instanceof StandardMaterial)) {
      throw new Error('Fragment instances did not retain the shared standard material.');
    }
    const setBuffer = vi.spyOn(mesh, 'thinInstanceSetBuffer');
    const latestColors = (): Float32Array => {
      for (let index = setBuffer.mock.calls.length - 1; index >= 0; index -= 1) {
        const call = setBuffer.mock.calls[index];
        if (call?.[0] === 'color' && call[1] instanceof Float32Array) return call[1];
      }
      throw new Error('Fragment mesh did not receive a color thin-instance buffer.');
    };

    debris.spawnBlast({ x: 0, y: 0, z: 0 }, [
      { x: 1, y: 2, z: 3, color: { r: 0.74, g: 0.48, b: 0.22, a: 1 } },
      { x: 2, y: 2, z: 3, color: { r: 0.38, g: 0.31, b: 0.24, a: 1 } },
    ]);
    expect(rounded(latestColors())).toEqual([0.74, 0.48, 0.22, 1, 0.38, 0.31, 0.24, 1]);
    expect(debris.trackedColorBytes).toBe(2 * 4 * Float32Array.BYTES_PER_ELEMENT);

    debris.spawnBlast({ x: 0, y: 0, z: 0 }, [
      { x: 3, y: 2, z: 3, color: { r: 0.48, g: 0.49, b: 0.44, a: 1 } },
    ]);
    expect(rounded(latestColors())).toEqual([0.74, 0.48, 0.22, 1, 0.38, 0.31, 0.24, 1, 0.48, 0.49, 0.44, 1]);

    debris.spawnBlast({ x: 0, y: 0, z: 0 }, [
      { x: 4, y: 2, z: 3, color: { r: 0.27, g: 0.34, b: 0.29, a: 1 } },
    ]);
    expect(rounded(latestColors())).toEqual([0.27, 0.34, 0.29, 1, 0.38, 0.31, 0.24, 1, 0.48, 0.49, 0.44, 1]);

    const subMesh = mesh.subMeshes[0];
    if (!subMesh) throw new Error('Fragment instance mesh did not create a render submesh.');
    await mesh.material.forceCompilationAsync(mesh, { useInstances: true });
    expect(mesh.material.isReadyForSubMesh(mesh, subMesh, true)).toBe(true);
    expect(subMesh.effect?.defines).toContain('#define INSTANCESCOLOR');
    expect(subMesh.effect?.defines).not.toContain('#define VERTEXALPHA');
    expect(Boolean(mesh.material.needAlphaBlending())).toBe(false);
    expect(Boolean(mesh.material.needAlphaBlendingForMesh(mesh))).toBe(false);

    debris.reset();
    expect(debris.trackedColorBytes).toBe(0);
    expect(latestColors()).toHaveLength(4);
  });

  it('does not allocate or expose a color buffer for the technical benchmark mode', async () => {
    const { debris, scene } = await createFixture(false);
    debris.ensure(3);
    expect(debris.trackedColorBytes).toBe(0);
    const mesh = scene.getMeshByName('fragment-instances');
    expect(mesh).toBeInstanceOf(Mesh);
    if (!(mesh instanceof Mesh)) throw new Error('Fragment instance mesh was not created.');
    expect(mesh.getVertexBuffer('color')).toBeUndefined();
  });

  it('reports bounded benchmark setup phases and preserves empty-center allocation', async () => {
    const { debris } = await createFixture(false);
    const empty = debris.relaunchBenchmark([], 3, 0);
    expect(debris.allocatedBodies).toBe(3);
    expect(empty.rigidDebrisSetupMs).toBeGreaterThanOrEqual(0);
    expect(empty.dustSetupMs).toBe(0);

    const launched = debris.relaunchBenchmark([{ x: 0, y: 0, z: 0 }], 3, 1);
    expect(launched.rigidDebrisSetupMs).toBeGreaterThanOrEqual(0);
    expect(launched.dustSetupMs).toBeGreaterThanOrEqual(0);
  });

  it('reports conservative per-body residency for new and retained debris only', async () => {
    const { debris, scene } = await createFixture(false);
    debris.ensure(3);
    expect(debris.getPhysicsResidencyBounds(0.25)).toEqual([]);

    debris.spawnBlast({ x: 10, y: 3, z: 20 }, [
      { x: 10, y: 3, z: 20 },
      { x: 70, y: 4, z: 80 },
    ]);
    const immediate = debris.getPhysicsResidencyBounds(0.25);
    expect(immediate).toHaveLength(2);
    expect(immediate[0]?.minX).toBeLessThan(10);
    expect(immediate[0]?.maxX).toBeGreaterThan(10);
    expect(immediate[0]?.minZ).toBeLessThan(20);
    expect(immediate[0]?.maxZ).toBeGreaterThan(20);
    expect(immediate[1]?.minX).toBeGreaterThan(immediate[0]?.maxX ?? Number.POSITIVE_INFINITY);

    const current = debris.getPhysicsResidencyBounds(0);
    const future = debris.getPhysicsResidencyBounds(0.5);
    expect(future[0]?.minX).toBeLessThan(current[0]?.minX ?? Number.NEGATIVE_INFINITY);
    expect(future[0]?.maxX).toBeGreaterThan(current[0]?.maxX ?? Number.POSITIVE_INFINITY);

    // The adapter disables transform pre-step after the first rendered frame;
    // retained bodies must continue pinning their independently clipped chunks.
    scene.onAfterRenderObservable.notifyObservers(scene);
    expect(debris.getPhysicsResidencyBounds(0.25)).toHaveLength(2);

    debris.reset();
    expect(debris.getPhysicsResidencyBounds(0.25)).toEqual([]);
  });

  it('rejects invalid residency horizons', async () => {
    const { debris } = await createFixture(false);
    expect(() => debris.getPhysicsResidencyBounds(-0.1)).toThrow(RangeError);
    expect(() => debris.getPhysicsResidencyBounds(Number.NaN)).toThrow(RangeError);
  });

  it('uses a cooler, less saturated soil cloud for forest blasts', async () => {
    const desert = await createFixture(false, 'desert');
    const forest = await createFixture(false, 'forest');
    desert.debris.spawnBlast({ x: 0, y: 0, z: 0 }, []);
    forest.debris.spawnBlast({ x: 0, y: 0, z: 0 }, []);

    const desertParticles = particleSystem(desert.scene);
    const forestParticles = particleSystem(forest.scene);
    const desertWarmth = desertParticles.color1.r - desertParticles.color1.b;
    const forestWarmth = forestParticles.color1.r - forestParticles.color1.b;

    expect(forestWarmth).toBeLessThan(desertWarmth);
    expect(forestParticles.color1.r - forestParticles.color1.g).toBeLessThan(
      desertParticles.color1.r - desertParticles.color1.g,
    );
    expect(forestParticles.getCapacity()).toBe(desertParticles.getCapacity());
    expect(forestParticles.emitRate).toBe(desertParticles.emitRate);
  });
});

async function createFixture(fragmentColors: boolean, dustStyle?: DebrisDustStyle): Promise<Fixture> {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const wasmBinary = new Uint8Array(await readFile(havokWasmPath)).buffer;
  const havok = await HavokPhysics({ wasmBinary });
  scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
  const light = new DirectionalLight('sun', new Vector3(-1, -2, -1), scene);
  const shadows = new ShadowGenerator(64, light);
  const debris = new DebrisEffects(scene, shadows, {
    maxBodies: 3,
    maxParticleBursts: 1,
    fragmentColors,
    dustStyle,
  });
  const fixture = { engine, scene, debris };
  fixtures.push(fixture);
  return fixture;
}

function particleSystem(scene: Scene): GPUParticleSystem {
  const particles = scene.particleSystems.find((candidate) => candidate.name === 'blast-dust');
  expect(particles).toBeInstanceOf(GPUParticleSystem);
  if (!(particles instanceof GPUParticleSystem))
    throw new Error('Blast dust particle system was not created.');
  return particles;
}

function rounded(buffer: ArrayLike<number> | null): number[] {
  return Array.from(buffer ?? [], (value) => Number(value.toFixed(2)));
}

class TestCanvas {
  width: number;
  height: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  getContext(): TestCanvasContext {
    return new TestCanvasContext();
  }
}

class TestCanvasContext {
  fillStyle: string | Pick<CanvasGradient, 'addColorStop'> = '';

  createRadialGradient(): Pick<CanvasGradient, 'addColorStop'> {
    return { addColorStop: () => undefined };
  }

  fillRect(): void {}
}
