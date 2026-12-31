import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';

import { createEnemyHelicopterModel } from './enemy-helicopters.js';

describe('enemy helicopter miniatures', () => {
  it.each(['mi-24', 'mi-28', 'ka-50'] as const)(
    'keeps the %s silhouette inside the authored presentation envelope',
    (variant) => {
      const { engine, scene } = createFixture();
      const model = createEnemyHelicopterModel(scene, variant, variant);

      try {
        // Check the fixed airframe's axis-aligned footprint separately from the rotor sweep.
        // Decorative tail tips can extend outside the simulation's spherical hit volume.
        const rotors = [...model.mainRotors, ...(model.tailRotor ? [model.tailRotor] : [])];
        const bounds = model.body.getHierarchyBoundingVectors(
          true,
          (node) => !rotors.some((rotor) => node.isDescendantOf(rotor)),
        );
        const meshes = model.root.getChildMeshes() as Mesh[];
        const expectedCasters = meshes.filter(
          ({ name }) => !name.includes('cockpit') && !name.endsWith('-optic-lens') && !name.endsWith('-blur'),
        );

        expect(model.root.position.asArray()).toEqual([0, 0, 0]);
        expect(model.weaponAnchor.parent).toBe(model.body);
        expect(model.weaponAnchor.position.z).toBeGreaterThan(0);
        expect(new Set(model.opaqueShadowMeshes)).toEqual(new Set(expectedCasters));
        expect(model.opaqueShadowMeshes.every(({ name }) => !name.includes('cockpit'))).toBe(true);
        expect(model.opaqueShadowMeshes.every(({ name }) => !name.endsWith('-blur'))).toBe(true);
        expect(meshes.length).toBeGreaterThanOrEqual(20);
        expect(meshes.length).toBeLessThanOrEqual(40);
        expect(bounds.min.x).toBeGreaterThanOrEqual(-2.25);
        expect(bounds.max.x).toBeLessThanOrEqual(2.25);
        expect(bounds.min.z).toBeGreaterThanOrEqual(-2.25);
        expect(bounds.max.z).toBeLessThanOrEqual(2.25);
        expect(bounds.min.y).toBeGreaterThanOrEqual(-0.91);
        expect(bounds.max.y).toBeLessThanOrEqual(1.5);
        const complete = model.body.getHierarchyBoundingVectors(true);
        const reach = variant === 'mi-24' ? 2.57 : variant === 'mi-28' ? 2.41 : 2.25;
        for (const axis of ['x', 'z'] as const) {
          expect(complete.min[axis]).toBeGreaterThanOrEqual(-reach);
          expect(complete.max[axis]).toBeLessThanOrEqual(reach);
        }
        expect(complete.max.y).toBeLessThanOrEqual(1.55);
      } finally {
        model.dispose();
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('gives the Hind a bulky cabin, tandem glazing, five main blades and three tail blades', () => {
    const { engine, scene } = createFixture();
    const model = createEnemyHelicopterModel(scene, 'hind', 'mi-24');

    try {
      expect(scene.getMeshByName('enemy-hind-mi24-cabin')).not.toBeNull();
      expect(scene.getMeshByName('enemy-hind-mi24-cockpit-front')).not.toBeNull();
      expect(scene.getMeshByName('enemy-hind-mi24-cockpit-rear')).not.toBeNull();
      expect(scene.getMeshByName('enemy-hind-mi24-tail-boom')).not.toBeNull();
      expect(
        model.root.getChildMeshes().filter(({ name }) => name.includes('mi24-cabin-window')),
      ).toHaveLength(4);
      expect(scene.getMeshByName('enemy-hind-mi24-stub-wing-1')?.rotation.z).toBeCloseTo(-0.22);
      expect(mainBlades(model)).toHaveLength(5);
      expect(tailBlades(model)).toHaveLength(3);
    } finally {
      model.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('gives the Havoc stepped glazing, a nose radome and a four-blade tail rotor', () => {
    const { engine, scene } = createFixture();
    const model = createEnemyHelicopterModel(scene, 'havoc', 'mi-28');

    try {
      expect(scene.getMeshByName('enemy-havoc-mi28-cockpit-front')).not.toBeNull();
      expect(scene.getMeshByName('enemy-havoc-mi28-cockpit-rear')).not.toBeNull();
      expect(scene.getMeshByName('enemy-havoc-mi28-nose-radome')).not.toBeNull();
      expect(scene.getMeshByName('enemy-havoc-mi28-tail-plane')).not.toBeNull();
      expect(
        model.root.getChildMeshes().filter(({ name }) => name.includes('mi28-landing-wheel')),
      ).toHaveLength(2);
      const fuselage = scene.getMeshByName('enemy-havoc-mi28-fuselage')!;
      fuselage.computeWorldMatrix(true);
      const { minimumWorld, maximumWorld } = fuselage.getBoundingInfo().boundingBox;
      expect(maximumWorld.x - minimumWorld.x).toBeLessThan(maximumWorld.z - minimumWorld.z);
      expect(mainBlades(model)).toHaveLength(5);
      expect(tailBlades(model)).toHaveLength(4);
    } finally {
      model.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it.each([
    ['mi-24', 'hind', 'enemy-hind-mi24-gun-barrel'],
    ['mi-28', 'havoc', 'enemy-havoc-mi28-gun-barrel'],
  ] as const)('places the %s weapon anchor at its chin barrel tip', (variant, id, barrelName) => {
    const { engine, scene } = createFixture();
    const model = createEnemyHelicopterModel(scene, id, variant);

    try {
      const barrel = scene.getMeshByName(barrelName)!;
      barrel.computeWorldMatrix(true);
      model.weaponAnchor.computeWorldMatrix(true);
      const muzzle = model.weaponAnchor.getAbsolutePosition();
      const bounds = barrel.getBoundingInfo().boundingBox;
      expect(muzzle.x).toBeCloseTo(barrel.getAbsolutePosition().x);
      expect(muzzle.y).toBeCloseTo(barrel.getAbsolutePosition().y);
      expect(muzzle.z).toBeCloseTo(bounds.maximumWorld.z);
    } finally {
      model.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('gives the single-seat Ka-50 counter-rotating coaxial rotors and no tail rotor', () => {
    const { engine, scene } = createFixture();
    const model = createEnemyHelicopterModel(scene, 'hokum', 'ka-50');

    try {
      expect(scene.getMeshByName('enemy-hokum-ka50-cockpit-single')).not.toBeNull();
      expect(scene.getMeshByName('enemy-hokum-ka50-side-cannon')).not.toBeNull();
      expect(scene.getMeshByName('enemy-hokum-ka50-tail-fin--1')).not.toBeNull();
      expect(scene.getMeshByName('enemy-hokum-ka50-tail-fin-1')).not.toBeNull();
      expect(model.mainRotors).toHaveLength(2);
      expect(model.tailRotor).toBeNull();
      expect(mainBlades(model)).toHaveLength(6);

      model.animateRotors(1 / 60);
      expect(model.mainRotors[0]?.rotation.y).toBeGreaterThan(0);
      expect(model.mainRotors[1]?.rotation.y).toBeLessThan(0);
      expect(model.mainRotors[0]?.rotation.y).toBeCloseTo(-(model.mainRotors[1]?.rotation.y ?? 0));
    } finally {
      model.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it.each(['mi-24', 'mi-28'] as const)(
    'animates %s rotors without allocating and disposes owned resources',
    (variant) => {
      const { engine, scene } = createFixture();
      const model = createEnemyHelicopterModel(scene, variant, variant);
      const meshCount = scene.meshes.length;
      const materialCount = scene.materials.length;

      expect(materialCount).toBe(6);
      expect(model.tailRotor).not.toBeNull();
      model.animateRotors(1 / 60);
      model.animateRotors(1 / 30);
      expect(scene.meshes).toHaveLength(meshCount);
      expect(model.mainRotors[0]?.rotation.y).toBeGreaterThan(0);
      expect(model.tailRotor?.rotation.x).toBeGreaterThan(0);

      model.dispose();
      expect(scene.meshes).toHaveLength(0);
      expect(scene.materials).toHaveLength(0);
      expect(() => model.dispose()).not.toThrow();

      scene.dispose();
      engine.dispose();
    },
  );
});

function mainBlades(model: ReturnType<typeof createEnemyHelicopterModel>): readonly Mesh[] {
  return model.opaqueShadowMeshes.filter(
    ({ name }) => name.includes('main-rotor') && name.includes('-blade-'),
  );
}

function tailBlades(model: ReturnType<typeof createEnemyHelicopterModel>): readonly Mesh[] {
  return model.opaqueShadowMeshes.filter(({ name }) => name.includes('tail-rotor-blade-'));
}

function createFixture(): { engine: NullEngine; scene: Scene } {
  const engine = new NullEngine();
  return { engine, scene: new Scene(engine) };
}
