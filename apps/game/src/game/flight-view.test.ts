import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import {
  configureDesertScene,
  configureFlightLighting,
  configureFlightScene,
  configureTerrainAppearance,
  createFlightLighting,
  createTerrainMaterial,
} from './flight-view';

describe('flight biome appearance', () => {
  it('switches forest and desert on the existing scene, lights and terrain material', () => {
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
