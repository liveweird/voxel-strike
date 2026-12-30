import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { expect, it } from 'vitest';

import { createModelPaint } from './model-viewer-paint';

it('repaints named opaque body slots and restores the authored colors exactly', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const authored = new Color3(0.12, 0.21, 0.32);
  const names = ['olive', 'helicopter-sand', 'enemy-ka50-olive', 'steel', 'enemy-mi28-glass', 'panel-olive'];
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
