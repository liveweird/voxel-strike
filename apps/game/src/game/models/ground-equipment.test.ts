import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import { createGroundEquipment } from './ground-equipment.js';

describe('tracked ground-equipment miniatures', () => {
  it.each(['bmp-2', 't-72', 't-80', 'zsu-23-4', '2k22-tunguska-m'] as const)(
    'builds a grounded %s with bounded hull, registered parts and exact muzzle anchors',
    (variant) => {
      const { engine, scene, materials } = createFixture();
      const model = createGroundEquipment(scene, materials, variant, variant);

      try {
        const meshes = model.root.getChildMeshes() as Mesh[];
        const bounds = model.root.getHierarchyBoundingVectors(true);
        const hull = scene.getMeshByName(`ground-${variant}-${variant}-hull`)!;
        hull.computeWorldMatrix(true);
        const hullBounds = hull.getBoundingInfo().boundingBox;
        const borrowed = new Set<Material>(Object.values(materials));

        expect(model.root.position.asArray()).toEqual([0, 0, 0]);
        expect(model.swivel.parent).toBe(model.root);
        expect(model.primaryWeaponAnchor).toBe(model.weaponAnchors[0]);
        expect(model.weaponAnchors.length).toBeGreaterThan(0);
        expect(model.weaponAnchors.every(({ parent }) => parent === model.swivel)).toBe(true);
        expect(new Set(model.recolorableParts)).toEqual(new Set(meshes));
        expect(new Set(model.opaqueShadowMeshes)).toEqual(new Set(meshes));
        expect(
          model.recolorableParts.every(({ material }) => material !== null && borrowed.has(material)),
        ).toBe(true);
        expect(meshes.length).toBeLessThanOrEqual(32);
        expect(bounds.min.y).toBeGreaterThanOrEqual(0);
        expect(bounds.min.x).toBeGreaterThanOrEqual(-1.1);
        expect(bounds.max.x).toBeLessThanOrEqual(1.1);
        expect(bounds.min.z).toBeGreaterThanOrEqual(-1.6);
        expect(bounds.max.z).toBeLessThanOrEqual(2.1);
        expect(hullBounds.minimumWorld.z).toBeGreaterThanOrEqual(-1.6);
        expect(hullBounds.maximumWorld.z).toBeLessThanOrEqual(1.6);

        for (const anchor of model.weaponAnchors) {
          const barrelName = `${anchor.name.slice(0, -'-muzzle'.length)}-barrel`;
          const barrel = scene.getMeshByName(barrelName)!;
          barrel.computeWorldMatrix(true);
          anchor.computeWorldMatrix(true);
          expect(anchor.getAbsolutePosition().x).toBeCloseTo(barrel.getAbsolutePosition().x);
          expect(anchor.getAbsolutePosition().y).toBeCloseTo(barrel.getAbsolutePosition().y);
          expect(anchor.getAbsolutePosition().z).toBeCloseTo(
            barrel.getBoundingInfo().boundingBox.maximumWorld.z,
          );
        }

        const parts = [...model.recolorableParts];
        model.dispose();
        expect(model.root.isDisposed()).toBe(true);
        expect(parts.every((part) => part.isDisposed())).toBe(true);
        expect(scene.materials).toEqual(expect.arrayContaining(Object.values(materials)));
        expect(() => model.dispose()).not.toThrow();
      } finally {
        model.dispose();
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('distinguishes the sloped troop-carrying BMP-2 from the two low tank silhouettes', () => {
    const { engine, scene, materials } = createFixture();
    const bmp = createGroundEquipment(scene, materials, 'bmp', 'bmp-2');
    const t72 = createGroundEquipment(scene, materials, 't72', 't-72');
    const t80 = createGroundEquipment(scene, materials, 't80', 't-80');

    try {
      expect(scene.getMeshByName('ground-bmp-bmp-2-troop-deck')).not.toBeNull();
      expect(scene.getMeshByName('ground-bmp-bmp-2-sloped-upper-hull')?.rotation.x).toBeLessThan(0);
      expect(scene.getMeshByName('ground-bmp-bmp-2-rear-hatch')).not.toBeNull();
      expect(scene.getMeshByName('ground-bmp-bmp-2-autocannon-barrel')).not.toBeNull();
      expect(bmp.weaponAnchors).toHaveLength(1);

      expect(scene.getMeshByName('ground-t72-t-72-cast-turret')).not.toBeNull();
      expect(scene.getMeshByName('ground-t72-t-72-round-mantlet')).not.toBeNull();
      expect(scene.getMeshByName('ground-t72-t-72-t72-engine-deck')).not.toBeNull();

      expect(scene.getMeshByName('ground-t80-t-80-angular-turret')).not.toBeNull();
      expect(scene.getMeshByName('ground-t80-t-80-front-armor--1')).not.toBeNull();
      expect(scene.getMeshByName('ground-t80-t-80-front-armor-1')).not.toBeNull();
      expect(scene.getMeshByName('ground-t80-t-80-t80-engine-deck')).not.toBeNull();
      expect(t72.weaponAnchors).toHaveLength(1);
      expect(t80.weaponAnchors).toHaveLength(1);
    } finally {
      bmp.dispose();
      t72.dispose();
      t80.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('distinguishes Shilka quadruple guns from Tunguska paired side pods and radar', () => {
    const { engine, scene, materials } = createFixture();
    const shilka = createGroundEquipment(scene, materials, 'shilka', 'zsu-23-4');
    const tunguska = createGroundEquipment(scene, materials, 'tunguska', '2k22-tunguska-m');

    try {
      expect(scene.getMeshByName('ground-shilka-zsu-23-4-box-turret')).not.toBeNull();
      expect(scene.getMeshByName('ground-shilka-zsu-23-4-folding-radar-dish')).not.toBeNull();
      expect(shilka.weaponAnchors).toHaveLength(4);

      expect(scene.getMeshByName('ground-tunguska-2k22-tunguska-m-central-turret')).not.toBeNull();
      expect(scene.getMeshByName('ground-tunguska-2k22-tunguska-m-missile-pod--1')).not.toBeNull();
      expect(scene.getMeshByName('ground-tunguska-2k22-tunguska-m-missile-pod-1')).not.toBeNull();
      expect(scene.getMeshByName('ground-tunguska-2k22-tunguska-m-search-radar-dish')).not.toBeNull();
      expect(tunguska.weaponAnchors).toHaveLength(4);
      expect(tunguska.recolorableParts.filter(({ name }) => name.includes('-missile-tube-'))).toHaveLength(4);
    } finally {
      shilka.dispose();
      tunguska.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});

function createFixture(): {
  engine: NullEngine;
  scene: Scene;
  materials: Record<'olive' | 'sand' | 'dark', StandardMaterial>;
} {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  return {
    engine,
    scene,
    materials: {
      olive: new StandardMaterial('olive', scene),
      sand: new StandardMaterial('sand', scene),
      dark: new StandardMaterial('dark', scene),
    },
  };
}
