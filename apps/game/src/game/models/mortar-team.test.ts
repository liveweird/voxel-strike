import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import { createMortarTeam } from './mortar-team.js';

describe('mortar-team miniature', () => {
  it('builds a bounded supported team with registered parts and a tube muzzle', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const materials = {
      olive: new StandardMaterial('olive', scene),
      sand: new StandardMaterial('sand', scene),
      dark: new StandardMaterial('dark', scene),
    };
    const model = createMortarTeam(scene, materials, 'crew-one');
    try {
      const meshes = model.root.getChildMeshes();
      const bounds = model.root.getHierarchyBoundingVectors(true);
      model.weaponAnchor.computeWorldMatrix(true);
      expect(scene.getMeshByName('mortar-team-crew-one-baseplate')).not.toBeNull();
      expect(scene.getMeshByName('mortar-team-crew-one-tube')?.rotation.x).toBeLessThan(0);
      expect(meshes).toHaveLength(12);
      expect(model.recolorableParts).toHaveLength(12);
      expect(model.opaqueShadowMeshes).toHaveLength(12);
      expect(bounds.min.y).toBeGreaterThanOrEqual(-0.001);
      expect(bounds.max.y).toBeLessThanOrEqual(1.05);
      expect(bounds.min.x).toBeGreaterThanOrEqual(-0.7);
      expect(bounds.max.x).toBeLessThanOrEqual(0.7);
      expect(model.weaponAnchor.getAbsolutePosition().y).toBeGreaterThan(0.8);
      model.dispose();
      expect(model.root.isDisposed()).toBe(true);
      expect(() => model.dispose()).not.toThrow();
    } finally {
      model.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
