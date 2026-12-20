import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import { createScoutVehicle } from './scout-vehicles';

describe('scout vehicle miniatures', () => {
  it.each([
    ['uaz-469', 4],
    ['btr-80', 8],
  ] as const)(
    'builds a grounded %s with registered opaque parts and the expected wheels',
    (variant, wheelCount) => {
      const { engine, scene, materials } = createFixture();
      const model = createScoutVehicle(scene, materials, 'patrol-scout', variant);

      try {
        const childMeshes = model.root.getChildMeshes() as Mesh[];
        const wheels = childMeshes.filter(({ name }) => name.startsWith('scout-wheel-'));
        const bounds = hierarchyBounds(childMeshes);

        expect(model.root.position.y).toBe(0);
        expect(wheels).toHaveLength(wheelCount);
        expect(model.armoredParts).toHaveLength(childMeshes.length);
        expect(model.opaqueShadowMeshes).toEqual(model.armoredParts);
        expect(model.armoredParts.length).toBeLessThanOrEqual(32);
        const borrowedMaterials = new Set<Material>(Object.values(materials));
        expect(
          model.armoredParts.every(({ material }) => material !== null && borrowedMaterials.has(material)),
        ).toBe(true);
        expect(bounds.minimum.y).toBeGreaterThanOrEqual(-0.02);
        expect(bounds.maximum.y).toBeLessThan(1.7);
        expect(bounds.maximum.z - bounds.minimum.z).toBeGreaterThan(bounds.maximum.x - bounds.minimum.x);
        const maximumHorizontalRadius = Math.hypot(
          Math.max(Math.abs(bounds.minimum.x), Math.abs(bounds.maximum.x)),
          Math.max(Math.abs(bounds.minimum.z), Math.abs(bounds.maximum.z)),
        );
        expect(maximumHorizontalRadius).toBeLessThanOrEqual(1.35);
        expect(model.weaponHeight).toBeGreaterThan(1);
        expect(model.weaponHeight).toBeLessThan(1.5);
        expect(model.windupPosition.z).toBeGreaterThan(0);
        expect(scene.getMeshByName('scout-barrel-patrol-scout')?.parent).toBe(model.swivel);
      } finally {
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('keeps the armed UAZ and BTR silhouettes visually distinct', () => {
    const { engine, scene, materials } = createFixture();
    const uaz = createScoutVehicle(scene, materials, 'uaz', 'uaz-469');
    const btr = createScoutVehicle(scene, materials, 'btr', 'btr-80');

    try {
      expect(scene.getMeshByName('scout-windscreen-uaz--1')).not.toBeNull();
      expect(scene.getMeshByName('scout-windscreen-uaz-1')).not.toBeNull();
      expect(scene.getMeshByName('scout-spare-uaz')).not.toBeNull();
      expect(scene.getMeshByName('scout-pintle-uaz')?.parent).toBe(uaz.swivel);

      expect(scene.getMeshByName('scout-upper-hull-btr')).not.toBeNull();
      expect(scene.getMeshByName('scout-nose-btr')?.rotation.x).toBeLessThan(0);
      expect(scene.getMeshByName('scout-cupola-btr')?.parent).toBe(btr.swivel);
      expect(btr.armoredParts.length).toBeLessThan(uaz.armoredParts.length);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it.each(['uaz-469', 'btr-80'] as const)(
    'recursively disposes %s without taking ownership of borrowed materials',
    (variant) => {
      const { engine, scene, materials } = createFixture();
      const model = createScoutVehicle(scene, materials, variant, variant);
      const parts = [...model.armoredParts];

      model.root.dispose();

      expect(model.root.isDisposed()).toBe(true);
      expect(parts.every((part) => part.isDisposed())).toBe(true);
      expect(scene.materials).toEqual(expect.arrayContaining(Object.values(materials)));

      scene.dispose();
      engine.dispose();
    },
  );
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

function hierarchyBounds(meshes: readonly Mesh[]): {
  minimum: { x: number; y: number; z: number };
  maximum: { x: number; y: number; z: number };
} {
  const minimum = { x: Number.POSITIVE_INFINITY, y: Number.POSITIVE_INFINITY, z: Number.POSITIVE_INFINITY };
  const maximum = { x: Number.NEGATIVE_INFINITY, y: Number.NEGATIVE_INFINITY, z: Number.NEGATIVE_INFINITY };

  for (const mesh of meshes) {
    mesh.computeWorldMatrix(true);
    const bounds = mesh.getBoundingInfo().boundingBox;
    minimum.x = Math.min(minimum.x, bounds.minimumWorld.x);
    minimum.y = Math.min(minimum.y, bounds.minimumWorld.y);
    minimum.z = Math.min(minimum.z, bounds.minimumWorld.z);
    maximum.x = Math.max(maximum.x, bounds.maximumWorld.x);
    maximum.y = Math.max(maximum.y, bounds.maximumWorld.y);
    maximum.z = Math.max(maximum.z, bounds.maximumWorld.z);
  }

  return { minimum, maximum };
}
