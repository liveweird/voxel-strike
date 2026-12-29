import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { GroundEquipmentId } from '@voxel-strike/generation';
import { expect, it } from 'vitest';

import { GROUND_EQUIPMENT_PRESENTATION } from '../equipment-presentation';
import { glbBytes } from '../sortie-model-test-helpers';
import { loadGroundModelAsset } from './ground-model-asset';

it.each(Object.keys(GROUND_EQUIPMENT_PRESENTATION) as GroundEquipmentId[])(
  'loads %s from the shipped GLB and clones its rigid geometry independently',
  async (id) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadGroundModelAsset(scene, id, await glbBytes(id));
      try {
        const first = asset.instantiate('first');
        const second = asset.instantiate('second');
        expect(first.recolorableParts.length).toBeGreaterThan(0);
        expect(first.opaqueShadowMeshes).toHaveLength(second.opaqueShadowMeshes.length);
        expect(first.opaqueShadowMeshes.every(({ material }) => material instanceof PBRMaterial)).toBe(true);
        expect(first.weaponAnchor.isDescendantOf(first.swivel)).toBe(true);
        expect(second.weaponAnchor.isDescendantOf(second.swivel)).toBe(true);
        if (id === 'igla') expect(first.weaponAnchor.getAbsolutePosition().x).toBeCloseTo(0.18);

        first.root.position.x = 5;
        scene.incrementRenderId();
        first.weaponAnchor.computeWorldMatrix(true);
        expect(
          first.weaponAnchor.getAbsolutePosition().x - second.weaponAnchor.getAbsolutePosition().x,
        ).toBeCloseTo(5);
        first.root.dispose();
        expect(first.opaqueShadowMeshes.every((mesh) => mesh.isDisposed())).toBe(true);
        expect(second.opaqueShadowMeshes.every((mesh) => !mesh.isDisposed())).toBe(true);
        second.root.dispose();
      } finally {
        asset.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);
