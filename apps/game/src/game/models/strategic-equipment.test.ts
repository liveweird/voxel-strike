import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import { createStrategicEquipment } from './strategic-equipment.js';

const EXPECTED_ANCHORS = {
  '9k33-osa': 1,
  '9k37-buk': 1,
  's-300ps': 4,
  'scud-b': 1,
  'bm-21-grad': 1,
} as const;

describe('strategic ground-equipment miniatures', () => {
  it.each(['9k33-osa', '9k37-buk', 's-300ps', 'scud-b', 'bm-21-grad'] as const)(
    'builds a grounded, pad-bounded %s with borrowed materials and launcher anchors',
    (variant) => {
      const { engine, scene, materials } = createFixture();
      const model = createStrategicEquipment(scene, materials, variant, variant);

      try {
        const meshes = model.root.getChildMeshes() as Mesh[];
        const bounds = model.root.getHierarchyBoundingVectors(true);
        const borrowed = new Set<Material>(Object.values(materials));

        expect(model.root.position.asArray()).toEqual([0, 0, 0]);
        expect(model.swivel.parent).toBe(model.root);
        expect(model.weaponAnchors).toHaveLength(EXPECTED_ANCHORS[variant]);
        expect(model.primaryWeaponAnchor).toBe(model.weaponAnchors[0]);
        expect(model.weaponAnchors.every(({ parent }) => parent === model.swivel)).toBe(true);
        expect(new Set(model.recolorableParts)).toEqual(new Set(meshes));
        expect(new Set(model.opaqueShadowMeshes)).toEqual(new Set(meshes));
        expect(
          model.recolorableParts.every(({ material }) => material !== null && borrowed.has(material)),
        ).toBe(true);
        expect(meshes.length).toBeLessThanOrEqual(32);
        expect(bounds.min.y).toBeGreaterThanOrEqual(0);
        expect(maximumHorizontalRadius(meshes)).toBeLessThanOrEqual(1.75);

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

  it.each(['9k33-osa', '9k37-buk', 's-300ps'] as const)(
    'mirrors the entire %s upper assembly and clears the deck throughout a turn',
    (variant) => {
      const { engine, scene, materials } = createFixture();
      const model = createStrategicEquipment(scene, materials, 'check', variant);
      try {
        // Bounds alone miss skewed ribs, pitched banks and unequal reflector curvature.
        const upper = model.swivel.getChildMeshes();
        const vertices: Vector3[] = [];
        const tolerance = 1e-5;
        const slices = new Map<number, Vector3[]>();
        let radius = 0;
        const pivot = model.swivel.position;
        for (const mesh of upper) {
          const world = mesh.computeWorldMatrix(true);
          const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
          for (let i = 0; i < positions.length; i += 3) {
            const point = Vector3.TransformCoordinates(Vector3.FromArray(positions, i), world);
            const { x, z } = point;
            vertices.push(point);
            const key = Math.floor(z / tolerance);
            const slice = slices.get(key) ?? [];
            slice.push(point);
            slices.set(key, slice);
            radius = Math.max(radius, Math.hypot(x - pivot.x, z - pivot.z));
          }
        }
        const unmatched = vertices.filter(({ x, y, z }) => {
          const opposite = new Vector3(-x, y, z);
          // Include adjacent slices for vertices on a rounding boundary.
          const key = Math.floor(z / tolerance);
          return ![key - 1, key, key + 1].some((k) =>
            slices.get(k)?.some((point) => Vector3.DistanceSquared(point, opposite) < tolerance * tolerance),
          );
        });
        expect(unmatched).toHaveLength(0);
        // Yaw preserves height and distance from the pivot, even between quarter turns.
        expect(radius + Math.hypot(pivot.x, pivot.z)).toBeLessThan(1.75);
        // The S-300PS cab and shelter rise above the rack base, forward of its swept circle.
        const deck = model.root.getChildMeshes().filter((mesh) => {
          if (mesh.isDescendantOf(model.swivel)) return false;
          mesh.computeWorldMatrix(true);
          const box = mesh.getBoundingInfo().boundingBox;
          return box.minimumWorld.z <= pivot.z + radius && box.maximumWorld.z >= pivot.z - radius;
        });
        const top = Math.max(...deck.map((mesh) => mesh.getBoundingInfo().boundingBox.maximumWorld.y));
        for (const mesh of upper) {
          expect(mesh.getBoundingInfo().boundingBox.minimumWorld.y, mesh.name).toBeGreaterThanOrEqual(
            top - 1e-6,
          );
        }
      } finally {
        model.dispose();
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('distinguishes the six-wheel Osa boat hull from the tracked four-missile Buk', () => {
    const { engine, scene, materials } = createFixture();
    const osa = createStrategicEquipment(scene, materials, 'osa', '9k33-osa');
    const buk = createStrategicEquipment(scene, materials, 'buk', '9k37-buk');

    try {
      expect(osa.recolorableParts.filter(({ name }) => name.includes('-wheel-'))).toHaveLength(6);
      expect(scene.getMeshByName('strategic-osa-9k33-osa-boat-hull')).not.toBeNull();
      expect(scene.getMeshByName('strategic-osa-9k33-osa-sloped-nose')?.rotation.x).toBeLessThan(0);
      expect(scene.getMeshByName('strategic-osa-9k33-osa-canister-bank--1')).not.toBeNull();
      expect(scene.getMeshByName('strategic-osa-9k33-osa-tracking-radar-dish')).not.toBeNull();

      expect(buk.recolorableParts.filter(({ name }) => name.includes('-track-'))).toHaveLength(2);
      expect(
        buk.recolorableParts.filter(({ name }) => name.includes('-missile-') && name.endsWith('-body')),
      ).toHaveLength(4);
      expect(scene.getMeshByName('strategic-buk-9k37-buk-compact-radar-dish')).not.toBeNull();
      const osaCap = scene.getMeshByName('strategic-osa-9k33-osa-canister-cap--1-0')! as Mesh;
      const bukNose = scene.getMeshByName('strategic-buk-9k37-buk-missile-2-nose')! as Mesh;
      osa.primaryWeaponAnchor.computeWorldMatrix(true);
      buk.primaryWeaponAnchor.computeWorldMatrix(true);
      expect(minimumVertexDistance(osa.primaryWeaponAnchor.getAbsolutePosition(), osaCap)).toBeLessThan(
        0.0001,
      );
      expect(minimumVertexDistance(buk.primaryWeaponAnchor.getAbsolutePosition(), bukNose)).toBeLessThan(
        0.0001,
      );
    } finally {
      osa.dispose();
      buk.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('gives the S-300 four heavy canisters with anchors at their capped tops', () => {
    const { engine, scene, materials } = createFixture();
    const model = createStrategicEquipment(scene, materials, 's300', 's-300ps');

    try {
      expect(model.recolorableParts.filter(({ name }) => name.includes('-wheel-'))).toHaveLength(8);
      expect(model.recolorableParts.filter(({ name }) => name.includes('-launch-canister-'))).toHaveLength(4);
      expect(model.weaponAnchors).toHaveLength(4);
      for (const anchor of model.weaponAnchors) {
        const suffix = anchor.name.slice(anchor.name.indexOf('canister-tip-') + 'canister-tip-'.length);
        const cap = scene.getMeshByName(`strategic-s300-s-300ps-canister-cap-${suffix}`)!;
        cap.computeWorldMatrix(true);
        anchor.computeWorldMatrix(true);
        expect(anchor.getAbsolutePosition().x).toBeCloseTo(cap.getAbsolutePosition().x);
        expect(anchor.getAbsolutePosition().y).toBeCloseTo(cap.getBoundingInfo().boundingBox.maximumWorld.y);
        expect(anchor.getAbsolutePosition().z).toBeCloseTo(cap.getAbsolutePosition().z);
      }
    } finally {
      model.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('distinguishes the single raised Scud rocket from the grouped Grad rack', () => {
    const { engine, scene, materials } = createFixture();
    const scud = createStrategicEquipment(scene, materials, 'scud', 'scud-b');
    const grad = createStrategicEquipment(scene, materials, 'grad', 'bm-21-grad');

    try {
      const cradle = scene.getMeshByName('strategic-scud-scud-b-raised-cradle')!;
      const rocket = scene.getMeshByName('strategic-scud-scud-b-single-rocket-body')!;
      const nose = scene.getMeshByName('strategic-scud-scud-b-single-rocket-nose')! as Mesh;
      expect(cradle.rotation.x).toBeLessThan(-0.5);
      expect(rocket.rotation.x).toBeCloseTo(cradle.rotation.x + Math.PI / 2);
      expect(scud.weaponAnchors).toHaveLength(1);
      scud.primaryWeaponAnchor.computeWorldMatrix(true);
      expect(minimumVertexDistance(scud.primaryWeaponAnchor.getAbsolutePosition(), nose)).toBeLessThan(
        0.0001,
      );

      expect(scene.getMeshByName('strategic-grad-bm-21-grad-multi-tube-rack')).not.toBeNull();
      expect(grad.recolorableParts.filter(({ name }) => name.includes('-tube-group-'))).toHaveLength(6);
      expect(grad.recolorableParts.filter(({ name }) => name.includes('-wheel-'))).toHaveLength(6);
      expect(grad.weaponAnchors).toHaveLength(1);
      const port = scene.getMeshByName('strategic-grad-bm-21-grad-port-0-0.42')! as Mesh;
      grad.primaryWeaponAnchor.computeWorldMatrix(true);
      expect(minimumVertexDistance(grad.primaryWeaponAnchor.getAbsolutePosition(), port)).toBeLessThan(
        0.0001,
      );
    } finally {
      scud.dispose();
      grad.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});

function maximumHorizontalRadius(meshes: readonly Mesh[]): number {
  let maximum = 0;
  for (const mesh of meshes) {
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
    const world = mesh.computeWorldMatrix(true);
    for (let index = 0; index < positions.length; index += 3) {
      const point = Vector3.TransformCoordinates(
        new Vector3(positions[index]!, positions[index + 1]!, positions[index + 2]!),
        world,
      );
      maximum = Math.max(maximum, Math.hypot(point.x, point.z));
    }
  }
  return maximum;
}

function minimumVertexDistance(point: Vector3, mesh: Mesh): number {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const world = mesh.computeWorldMatrix(true);
  let minimum = Number.POSITIVE_INFINITY;
  for (let index = 0; index < positions.length; index += 3) {
    const vertex = Vector3.TransformCoordinates(
      new Vector3(positions[index]!, positions[index + 1]!, positions[index + 2]!),
      world,
    );
    minimum = Math.min(minimum, Vector3.Distance(point, vertex));
  }
  return minimum;
}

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
