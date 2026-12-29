import { readFile } from 'node:fs/promises';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { ThreatDefinition } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';

import { createGroundThreatView } from '../ground-threat-view.js';
import { createScoutVehicle, type ScoutVehicleModel } from './scout-vehicles.js';
import { loadUazAsset } from './uaz-asset.js';

const bytes = () => readFile(new URL('../../assets/models/uaz-469.glb', import.meta.url));

describe('UAZ GLB', () => {
  it('round-trips silhouette, colors, weapon pivots and opaque shadows', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const materials = {
      olive: paint(scene, 'olive', '#596244'),
      sand: paint(scene, 'sand', '#b69b65'),
      dark: paint(scene, 'dark', '#282c28'),
    };
    try {
      const asset = await loadUazAsset(scene, await bytes());
      const original = createScoutVehicle(scene, materials, 'original', 'uaz-469');
      const model = createScoutVehicle(scene, materials, 'glb', 'uaz-469', asset);
      expect(model.opaqueShadowMeshes).toEqual(model.armoredParts);
      expect(model.opaqueShadowMeshes).toHaveLength(original.opaqueShadowMeshes.length);
      expect(model.swivel.name).toBe('scout-swivel-glb');
      expect(model.windupPosition.equalsWithEpsilon(original.windupPosition)).toBe(true);
      expect(model.weaponHeight).toBeCloseTo(original.weaponHeight);
      for (const [heading, swivel] of [
        [0, 0],
        [0.7, -1.15],
      ]) {
        for (const candidate of [original, model]) {
          candidate.root.position.set(1, 2, 3);
          candidate.root.rotation.y = heading;
          candidate.swivel.rotation.y = swivel;
        }
        expect(
          modelBounds(model).every((point, index) => point.equalsWithEpsilon(modelBounds(original)[index])),
        ).toBe(true);
        expect(muzzle(model).equalsWithEpsilon(muzzle(original))).toBe(true);
      }
      const hull = model.armoredParts.find(({ name }) => name === 'scout-hull-glb');
      expect(hull?.material).toBeInstanceOf(PBRMaterial);
      expect(
        (hull?.material as PBRMaterial).albedoColor.equalsWithEpsilon(
          materials.olive.diffuseColor.toLinearSpace(true),
        ),
      ).toBe(true);
      model.root.dispose();
      expect(model.armoredParts.every((mesh) => mesh.isDisposed())).toBe(true);
      expect(asset.instantiate('next').armoredParts).toHaveLength(original.armoredParts.length);
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('lets the ground view aim and recolor an imported wreck independently of another scout', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const materials = {
      olive: paint(scene, 'olive'),
      sand: paint(scene, 'sand'),
      dark: paint(scene, 'dark'),
      burned: paint(scene, 'burned'),
      hostile: paint(scene, 'hostile'),
      hostileBeam: paint(scene, 'beam'),
      impact: paint(scene, 'impact'),
    };
    const definition: ThreatDefinition = {
      id: 'asset-scout',
      position: { x: 8, y: 1.5, z: 8 },
      radius: 1.5,
      armor: 40,
    };
    try {
      const asset = await loadUazAsset(scene, await bytes());
      const first = createGroundThreatView(
        scene,
        materials,
        definition,
        'uaz-469',
        () => 0,
        undefined,
        asset,
      );
      const second = createGroundThreatView(
        scene,
        materials,
        { ...definition, id: 'second-asset-scout' },
        'uaz-469',
        () => 0,
        undefined,
        asset,
      );
      first.update({ ...definition, aimingAt: { x: 12, y: 1.5, z: 8 }, windupTicksRemaining: 3 }, 0, 0);
      expect(first.muzzlePointAt(definition.position)).toMatchObject({
        x: expect.closeTo(8.96),
        y: expect.closeTo(1.33),
        z: expect.closeTo(7.66),
      });
      first.markDestroyed();
      expect(first.shadowMeshes.every((mesh) => mesh.material === materials.burned)).toBe(true);
      expect(second.shadowMeshes.every((mesh) => mesh.material instanceof PBRMaterial)).toBe(true);
      first.dispose();
      expect(first.shadowMeshes.every((mesh) => mesh.isDisposed())).toBe(true);
      expect(second.shadowMeshes.every((mesh) => !mesh.isDisposed())).toBe(true);
      second.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

it('imports the editor Apache GLB with its separate animated-part pivots intact', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    await Promise.all([
      import('@babylonjs/loaders/glTF/glTFFileLoader.js'),
      import('@babylonjs/loaders/glTF/2.0/index.js'),
    ]);
    const bytes = await readFile(new URL('../../assets/models/apache.glb', import.meta.url));
    const apache = await LoadAssetContainerAsync(bytes, scene, { pluginExtension: '.glb' });
    const attitude = apache.transformNodes.find(({ name }) => name === 'helicopter-attitude');
    expect(attitude).toBeDefined();
    for (const [pivot, mesh] of [
      ['main-rotor', 'main-rotor-blade-0'],
      ['tail-rotor', 'tail-rotor-blade-0'],
      ['nose-turret', 'nose-turret-barrel'],
    ]) {
      const joint = apache.transformNodes.find(({ name }) => name === pivot);
      expect(joint?.parent).toBe(attitude);
      expect(apache.meshes.find(({ name }) => name === mesh)?.parent).toBe(joint);
    }
    apache.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

function paint(scene: Scene, name: string, color = '#000000'): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = Color3.FromHexString(color);
  return material;
}

function modelBounds(model: ScoutVehicleModel): readonly Vector3[] {
  let minimum = new Vector3(Infinity, Infinity, Infinity);
  let maximum = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of model.armoredParts) {
    mesh.computeWorldMatrix(true);
    const bounds = mesh.getBoundingInfo().boundingBox;
    minimum = Vector3.Minimize(minimum, bounds.minimumWorld);
    maximum = Vector3.Maximize(maximum, bounds.maximumWorld);
  }
  return [minimum, maximum];
}

function muzzle(model: ScoutVehicleModel): Vector3 {
  model.weaponAnchor.computeWorldMatrix(true);
  return model.weaponAnchor.getAbsolutePosition();
}
