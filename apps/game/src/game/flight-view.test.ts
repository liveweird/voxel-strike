import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import {
  configureDesertScene,
  configureFlightLighting,
  configureFlightScene,
  configureTerrainShadowExtent,
  configureTerrainAppearance,
  createFlightCamera,
  createFlightLighting,
  createTerrainMaterial,
  getTerrainCameraBounds,
} from './flight-view';

describe('flight biome appearance', () => {
  it('switches biomes on the existing scene, lights and terrain material', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      configureDesertScene(scene);
      const lighting = createFlightLighting(scene);
      const material = createTerrainMaterial(scene);
      const initialResources = [scene.lights.length, scene.materials.length, scene.textures.length];

      const desertValues = {
        fog: scene.fogColor.asArray(),
        ambient: scene.ambientColor.asArray(),
        clear: scene.clearColor.asArray(),
        sky: lighting.sky.diffuse.asArray(),
        sun: lighting.sun.diffuse.asArray(),
        terrainAmbient: material.ambientColor.asArray(),
      };
      expect(scene.fogStart).toBe(72);
      expect(lighting.sky.intensity).toBe(0.68);
      expect(lighting.sun.intensity).toBe(1.42);
      expect(material.specularPower).toBe(24);

      for (let iteration = 0; iteration < 3; iteration += 1) {
        configureFlightScene(scene, 'forest');
        configureFlightLighting(lighting, 'forest');
        configureTerrainAppearance(material, 'forest');
        expect(scene.fogColor.asArray()).toEqual(Color3.FromHexString('#94aaa0').asArray());
        expect(lighting.sky.diffuse.asArray()).toEqual(Color3.FromHexString('#e2eee6').asArray());
        expect(material.ambientColor.asArray()).toEqual(Color3.FromHexString('#687f60').asArray());

        configureFlightScene(scene, 'arctic');
        configureFlightLighting(lighting, 'arctic');
        configureTerrainAppearance(material, 'arctic');
        expect(scene.fogColor.b).toBeGreaterThan(scene.fogColor.r);
        expect(lighting.sky.diffuse.b).toBeGreaterThan(lighting.sky.diffuse.r);
        expect(material.ambientColor.b).toBeGreaterThan(material.ambientColor.r);

        configureFlightScene(scene, 'desert');
        configureFlightLighting(lighting, 'desert');
        configureTerrainAppearance(material, 'desert');
        expect(scene.fogColor.asArray()).toEqual(desertValues.fog);
        expect(scene.ambientColor.asArray()).toEqual(desertValues.ambient);
        expect(scene.clearColor.asArray()).toEqual(desertValues.clear);
        expect(lighting.sky.diffuse.asArray()).toEqual(desertValues.sky);
        expect(lighting.sun.diffuse.asArray()).toEqual(desertValues.sun);
        expect(material.ambientColor.asArray()).toEqual(desertValues.terrainAmbient);
        expect([scene.lights.length, scene.materials.length, scene.textures.length]).toEqual(
          initialResources,
        );
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

describe('terrain camera residency', () => {
  it.each([
    [1_600, 900, 44, 32],
    [900, 1_600, 35.2, 32],
    [2_400, 900, 55, 32],
    [1_600, 900, 44, 16],
  ])(
    'covers Babylon-projected corners at %ix%i with view height %f and terrain height %f',
    (width, height, viewHeight, worldHeight) => {
      const { engine, scene, camera } = createCameraFixture(width, height, viewHeight);
      try {
        const bounds = getTerrainCameraBounds(camera, worldHeight, { x: 0, y: -1, z: 0 });
        const view = camera.getViewMatrix(true);
        const projection = camera.getProjectionMatrix(true);
        for (const screenX of [0, width / 2, width]) {
          for (const screenY of [0, height / 2, height]) {
            for (const planeY of [0, worldHeight]) {
              const point = projectedPlanePoint(screenX, screenY, planeY, width, height, view, projection);
              expect(point.x).toBeGreaterThanOrEqual(bounds.minX - 0.0001);
              expect(point.x).toBeLessThanOrEqual(bounds.maxX + 0.0001);
              expect(point.z).toBeGreaterThanOrEqual(bounds.minZ - 0.0001);
              expect(point.z).toBeLessThanOrEqual(bounds.maxZ + 0.0001);
            }
          }
        }
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('moves with camera lag and extends upstream for elevated sun casters', () => {
    const { engine, scene, camera } = createCameraFixture(1_600, 900, 44);
    try {
      const worldHeight = 32;
      const baseline = getTerrainCameraBounds(camera, worldHeight, { x: 0, y: -1, z: 0 });
      const withShadows = getTerrainCameraBounds(camera, worldHeight, {
        x: -0.72,
        y: -1.2,
        z: 0.48,
      });
      expect(withShadows.maxX).toBeCloseTo(baseline.maxX + worldHeight * 0.6, 5);
      expect(withShadows.minZ).toBeCloseTo(baseline.minZ - worldHeight * 0.4, 5);

      camera.setTarget(camera.target.add(new Vector3(19, 0, -7)), false, true, true);
      const moved = getTerrainCameraBounds(camera, worldHeight, { x: 0, y: -1, z: 0 });
      expect(moved.minX - baseline.minX).toBeCloseTo(19, 4);
      expect(moved.minZ - baseline.minZ).toBeCloseTo(-7, 4);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

describe('terrain shadow extent', () => {
  it('keeps the light transform stable when resident shadow casters change', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const camera = createFlightCamera(scene, { x: 64, y: 12, z: 64 });
      scene.activeCamera = camera;
      const lighting = createFlightLighting(scene);
      configureTerrainShadowExtent(lighting, { x: 128, y: 32, z: 128 });
      const nearCaster = CreateBox('near-caster', { size: 2 }, scene);
      nearCaster.position.set(12, 4, 12);
      lighting.shadows.addShadowCaster(nearCaster);
      scene.incrementRenderId();
      const before = Array.from(lighting.shadows.getTransformMatrix().asArray());

      lighting.shadows.removeShadowCaster(nearCaster);
      const farCaster = CreateBox('far-caster', { size: 8 }, scene);
      farCaster.position.set(116, 20, 108);
      lighting.shadows.addShadowCaster(farCaster);
      scene.incrementRenderId();
      const after = Array.from(lighting.shadows.getTransformMatrix().asArray());

      expect(lighting.sun.autoUpdateExtends).toBe(false);
      expect(lighting.sun.shadowFrustumSize).toBeGreaterThan(Math.hypot(128, 128));
      expect(after).toEqual(before);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

function createCameraFixture(width: number, height: number, viewHeight: number) {
  const engine = new NullEngine({
    renderWidth: width,
    renderHeight: height,
    textureSize: 512,
    deterministicLockstep: false,
    lockstepMaxSteps: 4,
  });
  const scene = new Scene(engine);
  const camera = createFlightCamera(scene, { x: 64, y: 12, z: 64 });
  scene.activeCamera = camera;
  camera.orthoTop = viewHeight / 2;
  camera.orthoBottom = -viewHeight / 2;
  camera.orthoLeft = (-viewHeight * width) / height / 2;
  camera.orthoRight = (viewHeight * width) / height / 2;
  return { engine, scene, camera };
}

function projectedPlanePoint(
  screenX: number,
  screenY: number,
  planeY: number,
  width: number,
  height: number,
  view: Matrix,
  projection: Matrix,
): Vector3 {
  const world = Matrix.Identity();
  const near = Vector3.Unproject(new Vector3(screenX, screenY, 0), width, height, world, view, projection);
  const far = Vector3.Unproject(new Vector3(screenX, screenY, 1), width, height, world, view, projection);
  const direction = far.subtract(near);
  return near.add(direction.scale((planeY - near.y) / direction.y));
}
