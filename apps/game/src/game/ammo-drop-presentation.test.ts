import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { type AmmoDropSnapshot, type SortieSnapshot } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { selectResourceAdvisory } from './resource-guidance.js';
import type { SortiePresentation } from './sortie-replay.js';
import { ammoDropAnnouncement, ammoDropHudText } from './sortie-hud.js';
import { createTestSortieVisuals } from './sortie-model-test-helpers';
import { ammoDropMapCue } from './tactical-map.js';

function drop(phase: AmmoDropSnapshot['phase'], phaseEndsAtTick: number | null = 160): AmmoDropSnapshot {
  return {
    id: 'ammo-drop',
    position: { x: 30, y: 2, z: 40 },
    phase,
    deliveriesCollected: phase === 'exhausted' ? 3 : 1,
    deliveriesTotal: 3,
    phaseStartedAtTick: 100,
    phaseEndsAtTick,
  };
}

describe('ammo drop presentation cues', () => {
  it('uses stable phase language and authoritative tick countdowns', () => {
    expect(ammoDropHudText(drop('waiting'), 101)).toBe('Ammo drop · In 1 s · 2 left');
    expect(ammoDropHudText(drop('descending'), 101)).toBe('Ammo drop · Descending · 1 s');
    expect(ammoDropHudText(drop('ready', null), 160)).toBe('Ammo drop · Ready · 2 left');
    expect(ammoDropHudText(drop('delayed'), 101)).toContain('Landing blocked');
    expect(ammoDropHudText(drop('exhausted', null), 160)).toContain('Reserve exhausted');
  });

  it('announces lifecycle transitions without embedding countdown values', () => {
    expect(ammoDropAnnouncement('waiting')).toBe('');
    expect(ammoDropAnnouncement('descending')).toBe('Ammunition drop descending.');
    expect(ammoDropAnnouncement('ready')).toBe('Ammunition drop ready for recovery.');
    expect(ammoDropAnnouncement('delayed')).toContain('Landing zone blocked');
    expect(ammoDropAnnouncement('exhausted')).toContain('reserve exhausted');
    expect(ammoDropAnnouncement('descending')).not.toMatch(/\d/);
  });

  it('distinguishes every drop phase on the tactical map', () => {
    expect(ammoDropMapCue('waiting')).toMatchObject({ label: 'D', filled: false });
    expect(ammoDropMapCue('descending')).toMatchObject({ label: '↓', filled: true });
    expect(ammoDropMapCue('ready')).toMatchObject({ label: 'A', filled: true });
    expect(ammoDropMapCue('delayed')).toMatchObject({ label: '!', filled: false });
    expect(ammoDropMapCue('exhausted')).toMatchObject({ label: '×', filled: false });
  });

  it('guides ammo shortages to an inbound drop but never armor or fuel shortages', () => {
    const definition = {
      resourceCapacities: { armor: 100, fuelTicks: 18_000, cannonAmmo: 500, rockets: 16 },
      ammoDrop: { id: 'ammo-drop', resources: { cannonAmmo: 100, rockets: 4 } },
    };
    const state = {
      status: 'active' as const,
      tick: 101,
      flightPosition: { x: 0, y: 4, z: 0 },
      resources: { armor: 100, fuelTicks: 18_000, cannonAmmo: 50, rockets: 16 },
      supplies: [],
      ammoDrop: drop('descending'),
    };
    expect(selectResourceAdvisory(definition, state)).toMatchObject({
      resource: 'cannonAmmo',
      message: 'Low cannon · Ammo drop descending',
      supply: { id: 'ammo-drop', source: 'ammo-drop', distance: 50 },
    });
    expect(
      selectResourceAdvisory(definition, {
        ...state,
        resources: { ...state.resources, armor: 30, cannonAmmo: 500 },
      }),
    ).toMatchObject({ resource: 'armor', supply: undefined });
    expect(
      selectResourceAdvisory(definition, {
        ...state,
        resources: { ...state.resources, fuelTicks: 3_600, cannonAmmo: 500 },
      }),
    ).toMatchObject({ resource: 'fuelTicks', supply: undefined });
  });
});

describe('ammo drop pooled world view', () => {
  it('descends by authoritative tick, lands, hides, and reuses the same crate', async () => {
    const landing = { x: 30, y: 2, z: 40 };
    const snapshot = {
      status: 'active',
      objectives: [],
      extractionTicks: 0,
      requiredExtractionTicks: 60,
      combat: {
        formatVersion: '3.0.0',
        tick: 150,
        flight: { position: { x: 10, y: 6, z: 10 }, yawRadians: 0 },
        resources: { armor: 100, fuelTicks: 10_000, cannonAmmo: 100, rockets: 8 },
        threats: [],
        projectiles: [],
        supplies: [],
        explosives: [],
        status: 'active',
        failureReason: null,
      },
    } as unknown as SortieSnapshot;
    const mutable = snapshot.combat as typeof snapshot.combat & { ammoDrop: AmmoDropSnapshot };
    mutable.ammoDrop = {
      ...drop('descending', 200),
      position: landing,
      phaseStartedAtTick: 100,
    };
    const generated = {
      mission: {
        seed: 42,
        biome: 'desert',
        worldSize: { x: 100, y: 20, z: 100 },
        extractionPosition: { x: 10, y: 2, z: 10 },
        objectives: [],
      },
      world: {
        dimensions: { x: 100, y: 20, z: 100 },
        voxelSize: 1,
        getColumnSurfaceHeight: () => 2,
        getVoxel: () => 0,
        getMaterial: () => undefined,
      },
      combat: {
        threats: [],
        supplies: [],
        resourceCapacities: { armor: 100, fuelTicks: 10_000, cannonAmmo: 100, rockets: 8 },
        ammoDrop: {
          id: mutable.ammoDrop.id,
          landingSites: [landing, landing] as const,
          radius: 4,
          interactionTicks: 30,
          resources: { cannonAmmo: 100, rockets: 4 },
        },
      },
    } as unknown as SortiePresentation;
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const visuals = await createTestSortieVisuals(scene, shadows, generated);
    try {
      mutable.tick = 150;
      mutable.ammoDrop = {
        ...mutable.ammoDrop,
        phase: 'descending',
        phaseStartedAtTick: 100,
        phaseEndsAtTick: 200,
      };
      visuals.update(snapshot, 0, 0);
      const root = scene.getTransformNodeByName(`supply-${mutable.ammoDrop.id}`);
      const crate = scene.getTransformNodeByName(`supply-crate-${mutable.ammoDrop.id}`);
      const parachute = scene.getTransformNodeByName(`supply-parachute-${mutable.ammoDrop.id}`);
      if (!root || !crate || !parachute) throw new Error('Expected pooled ammo-drop assembly');
      expect(root.position.y).toBeCloseTo(mutable.ammoDrop.position.y + 11.06);
      expect(crate.isEnabled()).toBe(true);
      expect(parachute.isEnabled()).toBe(true);

      mutable.ammoDrop = { ...mutable.ammoDrop, phase: 'ready', phaseEndsAtTick: null };
      visuals.update(snapshot, 0, 0);
      expect(scene.getTransformNodeByName(`supply-${mutable.ammoDrop.id}`)).toBe(root);
      expect(root.position.y).toBeCloseTo(mutable.ammoDrop.position.y + 0.06);
      expect(parachute.isEnabled()).toBe(false);

      mutable.ammoDrop = { ...mutable.ammoDrop, phase: 'waiting', phaseEndsAtTick: 300 };
      visuals.update(snapshot, 0, 0);
      expect(root.isEnabled()).toBe(false);
      mutable.ammoDrop = {
        ...mutable.ammoDrop,
        phase: 'descending',
        phaseStartedAtTick: 300,
        phaseEndsAtTick: 400,
      };
      mutable.tick = 300;
      visuals.update(snapshot, 0, 0);
      expect(root.isEnabled()).toBe(true);
      expect(crate.isEnabled()).toBe(true);
      expect(parachute.isEnabled()).toBe(true);
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
