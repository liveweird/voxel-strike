import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import { createShoulderFiredSoldier } from './shoulder-fired-soldier';

describe('shoulder-fired missile soldier miniatures', () => {
  it.each(['igla', 'strela'] as const)(
    'builds a grounded, independently constructible %s variant',
    (variant) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      const materials = {
        olive: new StandardMaterial('olive', scene),
        sand: new StandardMaterial('sand', scene),
        dark: new StandardMaterial('dark', scene),
      };
      const model = createShoulderFiredSoldier(scene, materials, variant, variant);

      try {
        const launcher = scene.getMeshByName(`missile-soldier-launcher-${variant}`);
        const boots = model.root.getChildMeshes().filter(({ name }) => name.includes('-boot-'));
        const bounds = model.root.getHierarchyBoundingVectors(true);

        expect(model.root.position.y).toBe(0);
        expect(boots).toHaveLength(2);
        expect(launcher).not.toBeNull();
        expect(launcher?.rotation.x).toBeCloseTo(Math.PI / 2);
        expect(model.opaqueShadowMeshes).toEqual(model.armoredParts);
        expect(model.armoredParts).toHaveLength(model.root.getChildMeshes().length);
        expect(bounds.min.y).toBeGreaterThanOrEqual(0);
        // The tilted helmet's bounding box includes a little air above its crown.
        expect(bounds.max.y).toBeCloseTo(1.069, 3);
        expect(bounds.max.z).toBeCloseTo(variant === 'igla' ? 0.5084 : 0.4182, 4);
        const triangles = model.armoredParts.reduce((sum, mesh) => sum + mesh.getTotalIndices() / 3, 0);
        expect(triangles).toBeLessThan(6500);
        const borrowedMaterials = new Set<Material>(Object.values(materials));
        expect(
          model.armoredParts.every(({ material }) => material !== null && borrowedMaterials.has(material)),
        ).toBe(true);
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('distinguishes the Igla sight and front cap from the Strela rear bell and grip', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const materials = {
      olive: new StandardMaterial('olive', scene),
      sand: new StandardMaterial('sand', scene),
      dark: new StandardMaterial('dark', scene),
    };
    const igla = createShoulderFiredSoldier(scene, materials, 'igla', 'igla');
    const strela = createShoulderFiredSoldier(scene, materials, 'strela', 'strela');

    try {
      expect(scene.getMeshByName('missile-soldier-igla-sight-igla')).not.toBeNull();
      expect(scene.getMeshByName('missile-soldier-igla-front-igla')).not.toBeNull();
      expect(scene.getMeshByName('missile-soldier-strela-rear-strela')).not.toBeNull();
      expect(scene.getMeshByName('missile-soldier-strela-grip-strela')).not.toBeNull();
      expect(scene.getMeshByName('missile-soldier-launcher-igla')?.material).toBe(materials.dark);
      expect(scene.getMeshByName('missile-soldier-launcher-strela')?.material).toBe(materials.sand);

      const parts = [...igla.armoredParts, ...strela.armoredParts];
      igla.root.dispose();
      strela.root.dispose();
      expect(parts.every((part) => part.isDisposed())).toBe(true);
      expect(scene.materials).toEqual(expect.arrayContaining(Object.values(materials)));
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
