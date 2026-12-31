import { readFile } from 'node:fs/promises';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { expect, it } from 'vitest';

import { loadApacheAsset } from './apache-asset';
import { loadGroundModelAsset } from './ground-model-asset';
import { createModelPaint } from './model-paint';

it('repaints named opaque body slots and restores the authored colors exactly', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const authored = new Color3(0.12, 0.21, 0.32);
  const names = [
    'olive',
    'helicopter-sand',
    'enemy-ka50-olive',
    'steel',
    'enemy-mi28-glass',
    'enemy-ka50-sand',
    'panel-olive',
  ];
  const materials = names.map((name) => {
    const material = new PBRMaterial(name, scene);
    material.albedoColor.copyFrom(authored);
    return material;
  });
  const transparent = new PBRMaterial('sand', scene);
  transparent.alpha = 0.5;
  transparent.albedoColor.copyFrom(authored);
  const meshes = [...materials, transparent].map((material) => {
    const mesh = new Mesh(material.name, scene);
    mesh.material = material;
    return mesh;
  });
  try {
    const applyPaint = createModelPaint(meshes);
    applyPaint('desert');
    const desert = materials[0].albedoColor.clone();
    expect(desert.equals(authored)).toBe(false);
    expect(materials[1].albedoColor.equals(desert)).toBe(false);
    expect(materials[2].albedoColor.equals(desert)).toBe(true);

    applyPaint('forest');
    expect(materials[0].albedoColor.equals(desert)).toBe(false);
    applyPaint('arctic');
    expect(materials[0].albedoColor.r).toBeGreaterThan(desert.r);

    for (const material of [...materials.slice(3), transparent]) {
      expect(material.albedoColor.equals(authored), material.name).toBe(true);
    }

    applyPaint('original');
    for (const material of materials.slice(0, 3)) {
      expect(material.albedoColor.equals(authored), material.name).toBe(true);
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it.each([
  ['uaz-469', ['scout-driver-face-paint-test', 'scout-gunner-face-paint-test'], 'scout-hull-paint-test'],
  ['igla', ['missile-soldier-head-paint-test'], 'missile-soldier-torso-paint-test'],
  [
    'strela',
    ['missile-soldier-head-paint-test', 'missile-soldier-launcher-paint-test'],
    'missile-soldier-torso-paint-test',
  ],
] as const)('preserves the authored skin material when repainting %s', async (id, preserved, painted) => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const bytes = await readFile(new URL(`../../assets/models/${id}.glb`, import.meta.url));
    const asset = await loadGroundModelAsset(scene, id, bytes);
    try {
      const { root } = asset.instantiate('paint-test');
      const meshes = root.getChildMeshes();
      const findMaterial = (name: string) => {
        const material = meshes.find((mesh) => mesh.name === name)?.material;
        if (!(material instanceof PBRMaterial)) throw new Error(`Missing model material on ${name}.`);
        return material;
      };
      const skinMaterials = preserved.map(findMaterial);
      const originalSkin = skinMaterials.map((material) => material.albedoColor.clone());
      const bodyPaint = findMaterial(painted);
      const originalBody = bodyPaint.albedoColor.clone();

      for (const paint of ['desert', 'forest', 'arctic'] as const) {
        asset.applyPaint(paint);
        expect(
          skinMaterials.map((material) => material.albedoColor),
          paint,
        ).toEqual(originalSkin);
        expect(bodyPaint.albedoColor, paint).not.toEqual(originalBody);
      }
    } finally {
      asset.dispose();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('repaints the Longbow trim in every biome and preserves the canopy color', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const bytes = await readFile(new URL('../../assets/models/apache.glb', import.meta.url));
    const asset = await loadApacheAsset(scene, bytes);
    try {
      const { root } = asset.instantiate();
      const meshes = root.getChildMeshes();
      const findMaterial = (name: string) => {
        const material = meshes.find((mesh) => mesh.material?.name === name)?.material;
        if (!(material instanceof PBRMaterial)) throw new Error(`Missing Longbow material ${name}.`);
        return material;
      };
      const trim = findMaterial('helicopter-trim');
      const sand = findMaterial('helicopter-sand');
      const glass = findMaterial('helicopter-glass');
      const originalTrim = trim.albedoColor.clone();
      const originalGlass = glass.albedoColor.clone();
      for (const paint of ['desert', 'forest', 'arctic'] as const) {
        asset.applyPaint(paint);
        expect(trim.albedoColor, paint).toEqual(sand.albedoColor);
        expect(trim.albedoColor, paint).not.toEqual(originalTrim);
        expect(glass.albedoColor, paint).toEqual(originalGlass);
      }

      asset.applyPaint('original');
      expect(trim.albedoColor).toEqual(originalTrim);
    } finally {
      asset.dispose();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
