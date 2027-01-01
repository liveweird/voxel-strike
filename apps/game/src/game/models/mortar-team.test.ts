import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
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
      const plate = scene.getMeshByName('mortar-team-crew-one-baseplate')!;
      const tube = scene.getMeshByName('mortar-team-crew-one-tube')!;
      const halfLength = tube.getBoundingInfo().boundingBox.extendSize.y;
      const tubeEnd = (sign: number) =>
        Vector3.TransformCoordinates(new Vector3(0, sign * halfLength, 0), tube.computeWorldMatrix(true));
      expect(Vector3.Distance(tubeEnd(-1), plate.getAbsolutePosition())).toBeLessThan(1e-6);
      expect(Vector3.Distance(tubeEnd(1), model.weaponAnchor.getAbsolutePosition())).toBeLessThan(1e-6);
      for (const side of [-1, 1]) {
        const leg = scene.getMeshByName(`mortar-team-crew-one-bipod-${side}`)!;
        const joint = Vector3.TransformCoordinates(
          new Vector3(0, leg.getBoundingInfo().boundingBox.extendSize.y, 0),
          leg.computeWorldMatrix(true),
        );
        const local = Vector3.TransformCoordinates(joint, tube.getWorldMatrix().clone().invert());
        expect(Math.hypot(local.x, local.z)).toBeLessThan(0.06);
        expect(Math.abs(local.y)).toBeLessThan(halfLength);
      }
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
