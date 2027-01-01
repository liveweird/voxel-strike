import { readFile } from 'node:fs/promises';
import type { BoundingBox } from '@babylonjs/core/Culling/boundingBox.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { ThreatDefinition } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';

import { createAerialThreatView } from '../aerial-threat-view.js';
import { currentSortieDescriptor, resolveSortieRules } from '../sortie-rules.js';
import { loadEnemyHelicopterAsset } from './enemy-helicopter-asset.js';
import { createEnemyHelicopterModel } from './enemy-helicopters.js';

const cases = [
  { variant: 'mi-24', seed: 42, rotorBlurs: ['mi24-main-rotor-blur', 'mi24-tail-rotor-blur'] },
  { variant: 'mi-28', seed: 43, rotorBlurs: ['mi28-main-rotor-blur', 'mi28-tail-rotor-blur'] },
  { variant: 'ka-50', seed: 8, rotorBlurs: ['ka50-main-rotor-lower-blur', 'ka50-main-rotor-upper-blur'] },
] as const;

describe.each(cases)('$variant GLB', ({ variant, seed, rotorBlurs }) => {
  const bytes = () => readFile(new URL(`../../assets/models/${variant}.glb`, import.meta.url));

  it('fits the rigid GLB inside the smallest hundredth-unit hit sphere while banked', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadEnemyHelicopterAsset(scene, variant, await bytes());
      const model = asset.instantiate('airframe');
      model.root.position.set(13, 9.5, 6);
      model.root.rotation.y = -0.83;
      model.body.rotation.set(0.13, 0, -0.3);
      const rotors = [...model.mainRotors, ...(model.tailRotor ? [model.tailRotor] : [])];
      let reach = 0;
      for (const mesh of model.body.getChildMeshes()) {
        if (rotors.some((rotor) => mesh.isDescendantOf(rotor))) continue;
        const positions = mesh.getVerticesData('position');
        if (!positions) continue;
        const world = mesh.computeWorldMatrix(true);
        for (let i = 0; i < positions.length; i += 3) {
          const point = Vector3.TransformCoordinates(Vector3.FromArray(positions, i), world);
          reach = Math.max(reach, Vector3.Distance(point, model.root.position));
        }
      }
      expect(resolveSortieRules(currentSortieDescriptor(seed)).aircraftHitRadius).toBe(
        Math.ceil(reach * 100) / 100,
      );
      model.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
  it('matches the procedural bounds, pivots, muzzle and casters in its animated sortie pose', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadEnemyHelicopterAsset(scene, variant, await bytes());
      const original = createEnemyHelicopterModel(scene, 'original', variant);
      const imported = asset.instantiate('imported');
      expect(asset.variant).toBe(variant);
      expect(imported.variant).toBe(variant);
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
        expect(imported.mainRotors).toHaveLength(original.mainRotors.length);
        for (const [index, rotor] of imported.mainRotors.entries()) {
          const originalRotor = original.mainRotors[index]!;
          expectVector(absolute(rotor), absolute(originalRotor));
          expect(rotor.rotation.y).toBeCloseTo(originalRotor.rotation.y);
        }
        if (original.tailRotor) {
          expectVector(absolute(imported.tailRotor!), absolute(original.tailRotor));
          expect(imported.tailRotor?.rotation.x).toBeCloseTo(original.tailRotor.rotation.x);
        } else {
          expect(imported.tailRotor).toBeNull();
        }
        expectVector(absolute(imported.weaponAnchor), absolute(original.weaponAnchor));
        const [min, max] = bounds(original.opaqueShadowMeshes);
        const [importedMin, importedMax] = bounds(imported.opaqueShadowMeshes);
        expectVector(importedMin, min);
        expectVector(importedMax, max);
      }

      if (variant === 'ka-50') {
        const [lower, upper] = imported.mainRotors;
        expect(absolute(lower!).y).toBeLessThan(absolute(upper!).y);
        expect(Math.abs(lower!.rotation.y)).toBeGreaterThan(0.1);
        expect(lower!.rotation.y).toBeCloseTo(-upper!.rotation.y);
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
      const asset = await loadEnemyHelicopterAsset(scene, variant, await bytes());
      const first = createAerialThreatView(scene, materials, threat, seed, () => 1, asset);
      const second = createAerialThreatView(
        scene,
        materials,
        { ...threat, id: 'squadmate' },
        seed,
        () => 1,
        asset,
      );
      const original = createAerialThreatView(
        scene,
        materials,
        { ...threat, id: 'original' },
        seed,
        () => 1,
        {
          variant,
          instantiate: (id) => createEnemyHelicopterModel(scene, id, variant),
        },
      );
      expect(scene.getNodeByName('enemy-imported-root-asset')).not.toBeNull();
      const snapshot = {
        ...threat,
        position: { ...threat.position, x: 9, y: 8 },
        aimingAt: { x: 15, y: 5, z: 11 },
        windupTicksRemaining: 3,
      };
      for (const view of [first, second, original]) view.update(snapshot, 0.06, 0.06, 0);
      expectVector(first.muzzlePointAt(snapshot.position), original.muzzlePointAt(snapshot.position));
      const firstBlurs = rotorBlurs.map((name) => scene.getMeshByName(`enemy-imported-${name}`));
      const secondBlurs = rotorBlurs.map((name) => scene.getMeshByName(`enemy-squadmate-${name}`));
      expect(firstBlurs.map((mesh) => mesh?.isEnabled())).toEqual([true, true]);
      first.markDestroyed();
      first.update({ ...snapshot, armor: 0 }, 0, 0, 0);
      expect(firstBlurs.map((mesh) => mesh?.isEnabled())).toEqual([false, false]);
      expect(secondBlurs.map((mesh) => mesh?.isEnabled())).toEqual([true, true]);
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

it.each([
  { variant: 'mi-24', id: 'hind', label: 'mi24', tailBlades: 3, muzzle: [0, -0.621, 2.185] },
  { variant: 'mi-28', id: 'havoc', label: 'mi28', tailBlades: 4, muzzle: [0, -0.559, 1.978] },
] as const)(
  'keeps the shipped $variant airframe symmetric and its blades attached to their rotors',
  async ({ variant, id, label, tailBlades, muzzle }) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const bytes = await readFile(new URL(`../../assets/models/${variant}.glb`, import.meta.url));
      const asset = await loadEnemyHelicopterAsset(scene, variant, bytes);
      const model = asset.instantiate(id);
      const prefix = `enemy-${id}-${label}-`;
      const partBounds = (part: string) => meshBounds(scene, prefix + part);

      for (const part of ['engine', 'stub-wing', 'weapon-pod', 'landing-wheel']) {
        expectMirrorBounds(part, partBounds(`${part}--1`), partBounds(`${part}-1`));
      }
      expect(partBounds('tail-boom').centerWorld.x).toBeCloseTo(0, 4);
      if (variant === 'mi-24') {
        const gear = partBounds('nose-gear');
        expect(gear.maximumWorld.z).toBeLessThan(partBounds('chin-gun').minimumWorld.z);
        expect(gear.maximumWorld.z).toBeLessThan(partBounds('gun-barrel').minimumWorld.z);
      }
      const anchor = absolute(model.weaponAnchor);
      const barrel = partBounds('gun-barrel');
      expectVector(anchor, Vector3.FromArray(muzzle));
      expectVector(anchor, new Vector3(barrel.centerWorld.x, barrel.centerWorld.y, barrel.maximumWorld.z));

      const [mainRotor] = model.mainRotors;
      expect(model.mainRotors).toHaveLength(1);
      for (const [rotor, pivot, count] of [
        ['main', mainRotor, 5],
        ['tail', model.tailRotor, tailBlades],
      ] as const) {
        if (!pivot) throw new Error(`The ${variant} ${rotor} rotor pivot is missing.`);
        const blades = model.root
          .getChildMeshes()
          .filter((mesh) => mesh.name.startsWith(`${prefix}${rotor}-rotor-blade-`));
        expect(blades, rotor).toHaveLength(count);
        expect(scene.getMeshByName(`${prefix}${rotor}-tips`)?.isDescendantOf(pivot), rotor).toBe(true);
        expect(
          blades.every((blade) => blade.isDescendantOf(pivot)),
          rotor,
        ).toBe(true);
      }

      model.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  },
);

it('keeps the shipped Ka-50 airframe symmetric with two coaxial rotors and an aligned cannon', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const bytes = await readFile(new URL('../../assets/models/ka-50.glb', import.meta.url));
    const asset = await loadEnemyHelicopterAsset(scene, 'ka-50', bytes);
    const model = asset.instantiate('shark');
    const prefix = 'enemy-shark-ka50-';
    const partBounds = (part: string) => meshBounds(scene, prefix + part);

    for (const part of ['engine', 'stub-wing', 'weapon-pod', 'landing-wheel', 'tail-fin']) {
      expectMirrorBounds(part, partBounds(`${part}--1`), partBounds(`${part}-1`));
    }
    for (const part of ['tail-boom', 'cockpit-single']) {
      expect(partBounds(part).centerWorld.x, part).toBeCloseTo(0, 4);
    }
    const muzzle = absolute(model.weaponAnchor);
    expectVector(muzzle, new Vector3(0.567, -0.2625, 0.9975));
    const cannon = partBounds('side-cannon');
    expectVector(muzzle, new Vector3(cannon.centerWorld.x, cannon.centerWorld.y, cannon.maximumWorld.z));

    expect(model.mainRotors).toHaveLength(2);
    const [lower, upper] = model.mainRotors;
    if (!lower || !upper) throw new Error('The Ka-50 rotor pivots are missing.');
    const lowerPosition = absolute(lower);
    const upperPosition = absolute(upper);
    expect(lowerPosition.y).toBeLessThan(upperPosition.y);
    expect(lowerPosition.x).toBeCloseTo(0, 5);
    expect(upperPosition.x).toBeCloseTo(lowerPosition.x, 5);
    expect(upperPosition.z).toBeCloseTo(lowerPosition.z, 5);
    const lowerTips = partBounds('main-rotor-lower-tips');
    expect(lowerTips.minimumWorld.y).toBeGreaterThan(partBounds('tail-fin').maximumWorld.y);
    expect(lowerTips.minimumWorld.y).toBeGreaterThan(partBounds('markings').maximumWorld.y);
    expect(lowerTips.maximumWorld.y).toBeLessThan(partBounds('main-rotor-upper-tips').minimumWorld.y);
    expect(model.tailRotor).toBeNull();

    const meshes = model.root.getChildMeshes();
    expect(meshes.some((mesh) => mesh.name.startsWith(`${prefix}tail-rotor`))).toBe(false);
    for (const [layer, pivot] of [
      ['lower', lower],
      ['upper', upper],
    ] as const) {
      const rotor = `${prefix}main-rotor-${layer}`;
      const blades = meshes.filter((mesh) => mesh.name.startsWith(`${rotor}-blade-`));
      expect(blades.map((blade) => blade.name).sort()).toEqual(
        [0, 1, 2].map((index) => `${rotor}-blade-${index}`),
      );
      expect(
        blades.every((blade) => blade.isDescendantOf(pivot)),
        layer,
      ).toBe(true);
      expect(scene.getMeshByName(`${rotor}-tips`)?.isDescendantOf(pivot), layer).toBe(true);
    }

    model.dispose();
    asset.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

function expectMirrorBounds(part: string, negative: BoundingBox, positive: BoundingBox): void {
  expect(positive.centerWorld.x, part).toBeGreaterThan(0);
  expect(negative.minimumWorld.asArray(), part).toEqual([
    expect.closeTo(-positive.maximumWorld.x, 4),
    expect.closeTo(positive.minimumWorld.y, 4),
    expect.closeTo(positive.minimumWorld.z, 4),
  ]);
  expect(negative.maximumWorld.asArray(), part).toEqual([
    expect.closeTo(-positive.minimumWorld.x, 4),
    expect.closeTo(positive.maximumWorld.y, 4),
    expect.closeTo(positive.maximumWorld.z, 4),
  ]);
}

function meshBounds(scene: Scene, name: string): BoundingBox {
  const mesh = scene.getMeshByName(name);
  if (!mesh || mesh.getTotalVertices() === 0) throw new Error(`The ${name} mesh is missing.`);
  mesh.computeWorldMatrix(true);
  return mesh.getBoundingInfo().boundingBox;
}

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
