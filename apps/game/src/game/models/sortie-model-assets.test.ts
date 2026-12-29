import { readFile } from 'node:fs/promises';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import { loadSortieModelAsset, type SortieModelId } from './sortie-model-assets.js';

function modelBytes(model: SortieModelId) {
  return readFile(new URL(`../../assets/models/${model}.glb`, import.meta.url));
}

describe('sortie prop GLBs', () => {
  it.each([
    ['legacy-turret', 'turret-test', 4],
    ['wave-raider', 'test', 4],
    ['supply-crate', 'supply-crate-test', 3],
    ['supply-parachute', 'supply-parachute-test', 5],
    ['rescue-person', 'objective-subject-test', 2],
    ['retrieve-case', 'objective-subject-test', 2],
    ['allied-relay', 'allied-relay', 3],
  ] as const)('loads %s as independently disposable shadow geometry', async (model, rootName, count) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadSortieModelAsset(scene, model, await modelBytes(model));
      const first = asset.instantiate('test');
      const second = asset.instantiate('second');
      expect(first.root.name).toBe(rootName);
      expect(first.parts).toHaveLength(count);
      expect(first.root.getChildMeshes()).toHaveLength(count);
      expect(first.parts.every((mesh) => mesh.isDescendantOf(first.root))).toBe(true);
      expect(first.parts.every((mesh) => !mesh.material?.needAlphaBlendingForMesh(mesh))).toBe(true);
      first.root.dispose();
      expect(first.parts.every((mesh) => mesh.isDisposed())).toBe(true);
      expect(second.parts.every((mesh) => !mesh.isDisposed())).toBe(true);
      second.root.dispose();
      asset.dispose();
      expect(scene.meshes).toHaveLength(0);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('keeps the legacy turret pivot and barrel in the original game axes', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadSortieModelAsset(scene, 'legacy-turret', await modelBytes('legacy-turret'));
      const { root, swivel, parts } = asset.instantiate('test');
      const barrel = parts.find(({ name }) => name === 'turret-barrel-test')!;
      expect(swivel?.name).toBe('turret-swivel-test');
      expect(swivel?.position.y).toBeCloseTo(0.62);
      expect(barrel.isDescendantOf(swivel!)).toBe(true);
      root.position.set(10, 2, 3);
      swivel!.rotation.y = Math.PI / 2;
      barrel.computeWorldMatrix(true);
      expect(barrel.getAbsolutePosition()).toMatchObject({
        x: expect.closeTo(11.2),
        y: expect.closeTo(3),
        z: expect.closeTo(3),
      });
      root.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('retains the authored relay colors and isolates a panel damage material replacement', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadSortieModelAsset(scene, 'allied-relay', await modelBytes('allied-relay'));
      const first = asset.instantiate('first');
      const second = asset.instantiate('second');
      const original = first.signal?.material;
      expect(first.signal?.name).toBe('allied-relay-panel');
      const mast = first.parts.find(({ name }) => name === 'allied-relay-mast')!;
      mast.computeWorldMatrix(true);
      expect(mast.getAbsolutePosition().x).toBeCloseTo(0.65);
      expect(original).toBeInstanceOf(PBRMaterial);
      const panel = original as PBRMaterial;
      expect(panel.albedoColor.equalsWithEpsilon(Color3.FromHexString('#2e8e9b').toLinearSpace(true))).toBe(
        true,
      );
      expect(panel.emissiveColor.equalsWithEpsilon(Color3.FromHexString('#42b9c3').toLinearSpace(true))).toBe(
        true,
      );
      first.signal!.material = new StandardMaterial('burned', scene);
      expect(second.signal?.material).toBe(original);
      first.root.dispose();
      second.root.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('reports an invalid turret GLB instead of returning a template with no swivel', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      await expect(
        loadSortieModelAsset(scene, 'legacy-turret', await modelBytes('rescue-person')),
      ).rejects.toThrow('turret-swivel');
      expect(scene.meshes).toHaveLength(0);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
