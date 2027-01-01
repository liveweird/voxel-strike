import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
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

        const tankFace = variant === 't-72' ? 'bores' : variant === 't-80' ? 'flaps' : undefined;
        for (const anchor of model.weaponAnchors) {
          const barrelName = `${anchor.name.slice(0, -'-muzzle'.length)}-barrel`;
          const barrel = scene.getMeshByName(barrelName)!;
          const face = tankFace ? scene.getMeshByName(`ground-${variant}-${variant}-${tankFace}`)! : barrel;
          barrel.computeWorldMatrix(true);
          face.computeWorldMatrix(true);
          anchor.computeWorldMatrix(true);
          expect(anchor.getAbsolutePosition().x).toBeCloseTo(barrel.getAbsolutePosition().x);
          expect(anchor.getAbsolutePosition().y).toBeCloseTo(barrel.getAbsolutePosition().y);
          expect(anchor.getAbsolutePosition().z).toBeCloseTo(
            face.getBoundingInfo().boundingBox.maximumWorld.z,
            4,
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
      expect(scene.getMeshByName('ground-tunguska-2k22-tunguska-m-search-radar-dish')).not.toBeNull();
      expect(tunguska.weaponAnchors).toHaveLength(4);

      const worldToSwivel = tunguska.swivel.computeWorldMatrix(true).clone().invert();
      for (const side of [-1, 1]) {
        const name = `ground-tunguska-2k22-tunguska-m-missile-pod-${side}`;
        const pod = tunguska.recolorableParts.find((mesh) => mesh.name === name);
        if (!pod) throw new Error(`The Tunguska missile pod ${name} is missing.`);
        expect(pod.isDescendantOf(tunguska.swivel)).toBe(true);
        expect(pod.material).toBe(materials.olive);
        const podToSwivel = pod.computeWorldMatrix(true).multiply(worldToSwivel);
        const positions = pod.getVerticesData(VertexBuffer.PositionKind) ?? [];
        const vertices: Vector3[] = [];
        for (let index = 0; index < positions.length; index += 3) {
          vertices.push(
            Vector3.TransformCoordinates(
              new Vector3(positions[index]!, positions[index + 1]!, positions[index + 2]!),
              podToSwivel,
            ),
          );
        }

        // A merged pod retains four separate circular cross-sections at each end.
        for (const x of [side * 0.727, side * 0.903]) {
          for (const y of [0.204, 0.38]) {
            for (const z of [-0.58, 0.56]) {
              const radius = 0.083;
              const rim = vertices.filter(
                (point) =>
                  Math.abs(point.z - z) < 0.001 &&
                  Math.abs(Math.hypot(point.x - x, point.y - y) - radius) < 0.001,
              );
              expect(rim.length, `${name} tube end at [${x}, ${y}, ${z}]`).toBeGreaterThanOrEqual(8);
              expect(Math.min(...rim.map((point) => point.x))).toBeCloseTo(x - radius, 2);
              expect(Math.max(...rim.map((point) => point.x))).toBeCloseTo(x + radius, 2);
              expect(Math.min(...rim.map((point) => point.y))).toBeCloseTo(y - radius, 2);
              expect(Math.max(...rim.map((point) => point.y))).toBeCloseTo(y + radius, 2);
            }
          }
        }
      }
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
