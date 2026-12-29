import { readFile } from 'node:fs/promises';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { ThreatDefinition } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';

import { createAerialThreatView } from '../aerial-threat-view.js';
import { createEnemyHelicopterModel } from './enemy-helicopters.js';
import { loadHindAsset } from './hind-asset.js';

const bytes = () => readFile(new URL('../../assets/models/mi-24.glb', import.meta.url));

describe('Mi-24 GLB', () => {
  it('matches the procedural Hind bounds, pivots, muzzle and casters in its animated sortie pose', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadHindAsset(scene, await bytes());
      const original = createEnemyHelicopterModel(scene, 'original', 'mi-24');
      const imported = asset.instantiate('imported');
      const normalize = (mesh: Mesh) => mesh.name.replace(/^enemy-(original|imported)-/, '');
      expect(imported.opaqueShadowMeshes.map(normalize).sort()).toEqual(
        original.opaqueShadowMeshes.map(normalize).sort(),
      );
      expect(imported.rotorBlurMeshes.map(normalize).sort()).toEqual(
        original.rotorBlurMeshes.map(normalize).sort(),
      );
      expect(imported.rotorBlurMeshes.every((mesh) => !mesh.isPickable)).toBe(true);

      for (const delta of [0, 0.04, 0.075]) {
        for (const model of [original, imported]) {
          model.root.position.set(13, 9.5, 6);
          model.root.rotation.y = -0.83;
          model.body.rotation.set(0.13, 0, -0.28);
          model.animateRotors(delta);
        }
        expectVector(absolute(imported.mainRotors[0]!), absolute(original.mainRotors[0]!));
        expectVector(absolute(imported.tailRotor!), absolute(original.tailRotor!));
        expectVector(absolute(imported.weaponAnchor), absolute(original.weaponAnchor));
        expect(imported.mainRotors[0]?.rotation.y).toBeCloseTo(original.mainRotors[0]!.rotation.y);
        expect(imported.tailRotor?.rotation.x).toBeCloseTo(original.tailRotor!.rotation.x);
        const [min, max] = bounds(original.opaqueShadowMeshes);
        const [importedMin, importedMax] = bounds(imported.opaqueShadowMeshes);
        expectVector(importedMin, min);
        expectVector(importedMax, max);
      }

      imported.dispose();
      expect(imported.root.isDisposed()).toBe(true);
      const next = asset.instantiate('next');
      expect(next.opaqueShadowMeshes).toHaveLength(original.opaqueShadowMeshes.length);
      next.dispose();
      original.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('keeps individual wrecks and rotor effects separate while preserving the original muzzle offset', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const threat: ThreatDefinition = {
      id: 'imported',
      position: { x: 8, y: 7, z: 8 },
      radius: 1.5,
      armor: 40,
    };
    const materials = {
      burned: new StandardMaterial('burned', scene),
      hostile: new StandardMaterial('hostile', scene),
      hostileBeam: new StandardMaterial('beam', scene),
      impact: new StandardMaterial('impact', scene),
    };
    try {
      const asset = await loadHindAsset(scene, await bytes());
      const first = createAerialThreatView(scene, materials, threat, 42, () => 1, asset);
      const second = createAerialThreatView(
        scene,
        materials,
        { ...threat, id: 'squadmate' },
        42,
        () => 1,
        asset,
      );
      const original = createAerialThreatView(scene, materials, { ...threat, id: 'original' }, 42, () => 1);
      const snapshot = {
        ...threat,
        position: { ...threat.position, x: 9, y: 8 },
        aimingAt: { x: 15, y: 5, z: 11 },
        windupTicksRemaining: 3,
      };
      for (const view of [first, second, original]) view.update(snapshot, 0.06, 0.06, 0);
      expectVector(first.muzzlePointAt(snapshot.position), original.muzzlePointAt(snapshot.position));
      const blur = scene.getMeshByName('enemy-imported-mi24-main-rotor-blur');
      const secondBlur = scene.getMeshByName('enemy-squadmate-mi24-main-rotor-blur');
      expect(blur?.isEnabled()).toBe(true);
      first.markDestroyed();
      first.update({ ...snapshot, armor: 0 }, 0, 0, 0);
      expect(blur?.isEnabled()).toBe(false);
      expect(secondBlur?.isEnabled()).toBe(true);
      expect(first.shadowMeshes.every((mesh) => mesh.material === materials.burned)).toBe(true);
      expect(second.shadowMeshes.every((mesh) => mesh.material !== materials.burned)).toBe(true);
      first.dispose();
      expect(first.shadowMeshes.every((mesh) => mesh.isDisposed())).toBe(true);
      expect(second.shadowMeshes.every((mesh) => !mesh.isDisposed())).toBe(true);
      second.dispose();
      original.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

function absolute(node: TransformNode): Vector3 {
  node.computeWorldMatrix(true);
  return node.getAbsolutePosition();
}

function expectVector(
  actual: Readonly<{ x: number; y: number; z: number }>,
  expected: Readonly<{ x: number; y: number; z: number }>,
): void {
  expect(actual.x).toBeCloseTo(expected.x, 5);
  expect(actual.y).toBeCloseTo(expected.y, 5);
  expect(actual.z).toBeCloseTo(expected.z, 5);
}

function bounds(meshes: readonly Mesh[]): readonly [Vector3, Vector3] {
  let minimum = new Vector3(Infinity, Infinity, Infinity);
  let maximum = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of meshes) {
    mesh.computeWorldMatrix(true);
    const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
    minimum = Vector3.Minimize(minimum, minimumWorld);
    maximum = Vector3.Maximize(maximum, maximumWorld);
  }
  return [minimum, maximum];
}
