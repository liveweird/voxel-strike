import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CONTRACT_FORMAT_VERSION } from '@voxel-strike/contracts';
import { AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import type { AirfieldResponseSnapshot } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';

import { airfieldHudCue } from './sortie-hud.js';
import { createSortieRuntimeFromDescriptor } from './sortie-replay.js';
import { latestSortieDescriptor } from './sortie-rules.js';
import { createTestSortieVisuals } from './sortie-model-test-helpers';
import { airfieldMapCue } from './tactical-map.js';
import { airfieldMarkerCue } from './target-indicators.js';

function response(
  phase: AirfieldResponseSnapshot['phase'],
  launchTicksRemaining = 0,
  lifted = false,
): AirfieldResponseSnapshot {
  return {
    formatVersion: '1.0.0',
    aircraftId: 'helicopter-patrol',
    installationId: 'airfield-installation',
    phase,
    launchTicksRemaining,
    lifted,
  };
}

async function createAircraftPresentation() {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
  const runtime = createSortieRuntimeFromDescriptor(
    latestSortieDescriptor(0, 'relaxed', AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION),
  );
  const snapshot = structuredClone(runtime.snapshot);
  const aircraft = snapshot.combat.threats.find(({ id }) => id === 'helicopter-patrol');
  if (!aircraft) throw new Error('Expected generated airfield response aircraft');
  const visuals = await createTestSortieVisuals(scene, shadows, runtime.generated);
  const root = scene.getTransformNodeByName('enemy-helicopter-patrol-root');
  if (!root) throw new Error('Expected airfield aircraft root');
  return {
    engine,
    scene,
    runtime,
    snapshot,
    aircraft,
    visuals,
    root,
    dispose(): void {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    },
  };
}

function destroyAircraft(targetId: string) {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    eventId: `${targetId}-destroyed`,
    sequence: 0,
    tick: 1,
    type: 'actor-destroyed' as const,
    targetId,
  };
}

describe('airfield response cues', () => {
  it('distinguishes every tactical-map state', () => {
    expect(airfieldMapCue('ready')).toEqual({ color: '#f7d686', label: 'P', filled: false });
    expect(airfieldMapCue('warning')).toEqual({ color: '#ffad62', label: '!', filled: true });
    expect(airfieldMapCue('takeoff')).toEqual({ color: '#ffe09c', label: '↑', filled: true });
    expect(airfieldMapCue('active')).toEqual({ color: '#ffc095', label: 'A', filled: true });
    expect(airfieldMapCue('destroyed')).toEqual({ color: '#817f73', label: '×', filled: false });
  });

  it('uses second-level countdown text while preserving authoritative phases', () => {
    expect(airfieldMarkerCue(response('ready'))).toEqual({
      phase: 'ready',
      label: 'parked at airfield',
    });
    expect(airfieldMarkerCue(response('warning', 301))).toEqual({
      phase: 'warning',
      label: 'launch warning, 6 seconds',
    });
    expect(airfieldHudCue(response('warning', 60))).toEqual({
      phase: 'warning',
      text: 'Airfield · Scramble in 1 s',
      announcement: 'Airfield response warning. Aircraft launch in 1 second.',
    });
    expect(airfieldHudCue(response('takeoff')).text).toContain('taking off');
    expect(airfieldHudCue(response('active')).text).toContain('airborne');
    expect(airfieldHudCue(response('destroyed')).text).toContain('destroyed');
  });
});

describe('airfield response aircraft presentation', () => {
  it('holds parked rotors, spools during warning, takes off, and settles a grounded wreck immediately', async () => {
    const presentation = await createAircraftPresentation();
    const { aircraft, root, runtime, scene, snapshot, visuals } = presentation;

    try {
      const rotor = scene.getTransformNodeByName('enemy-helicopter-patrol-mi24-main-rotor');
      const coil = scene.getMeshByName('aircraft-windup-helicopter-patrol');
      if (!rotor || !coil) throw new Error('Expected airfield aircraft presentation');
      const blur = root.getChildMeshes().filter(({ name }) => name.endsWith('-blur'));
      const parkedRotor = rotor.rotation.y;

      visuals.update(snapshot, 1 / 60, 0, 1 / 60, response('ready'));
      expect(rotor.rotation.y).toBe(parkedRotor);
      expect(blur.every((mesh) => !mesh.isEnabled())).toBe(true);
      expect(coil.isEnabled()).toBe(false);

      visuals.update(snapshot, 1 / 60, 1, 1 / 60, response('warning', 180));
      expect(rotor.rotation.y).not.toBe(parkedRotor);
      expect(blur.every((mesh) => mesh.isEnabled())).toBe(true);
      expect(coil.isEnabled()).toBe(true);

      const warningRotor = rotor.rotation.y;
      visuals.update(snapshot, 1 / 60, 2, 1 / 60, response('takeoff'));
      expect(rotor.rotation.y).not.toBe(warningRotor);
      expect(coil.isEnabled()).toBe(false);

      aircraft.armor = 0;
      visuals.consumeEvents([destroyAircraft(aircraft.id)]);
      visuals.update(snapshot, 0, 3, 0, response('destroyed'));
      const ground = runtime.terrain.surfaceHeight(aircraft.position.x, aircraft.position.z) ?? 0;
      expect(root.position.y).toBeCloseTo(ground + 1.1);
      expect(blur.every((mesh) => !mesh.isEnabled())).toBe(true);
      expect(visuals.aerialWreckPositions.get(aircraft.id)).toBe(root.position);

      visuals.dispose();
      expect(root.isDisposed()).toBe(true);
      expect(visuals.aerialWreckPositions.size).toBe(0);
    } finally {
      presentation.dispose();
    }
  }, 30_000);

  it.each([
    ['just after liftoff', 0.05],
    ['during active flight', 7],
  ])(
    'keeps ordinary crash animation for a response aircraft destroyed %s',
    async (_label, altitude) => {
      const presentation = await createAircraftPresentation();
      const { aircraft, root, runtime, snapshot, visuals } = presentation;
      try {
        const ground = runtime.terrain.surfaceHeight(aircraft.position.x, aircraft.position.z) ?? 0;
        aircraft.position.y = ground + 1.1 + altitude;
        aircraft.armor = 0;
        visuals.consumeEvents([destroyAircraft(aircraft.id)]);

        visuals.update(snapshot, 0, 0, 0, response('destroyed', 0, true));
        const deathHeight = aircraft.position.y;
        expect(root.position.y).toBeCloseTo(deathHeight);
        expect(root.position.y).toBeGreaterThan(ground + 1.1);

        visuals.update(snapshot, 0, 0, 0.1, response('destroyed', 0, true));
        expect(root.position.y).toBeLessThan(deathHeight);
        expect(root.position.y).toBeGreaterThanOrEqual(ground + 1.1);
      } finally {
        presentation.dispose();
      }
    },
    30_000,
  );

  it('restores a previously lifted destroyed response aircraft as an already settled wreck', async () => {
    const presentation = await createAircraftPresentation();
    const { aircraft, root, runtime, snapshot, visuals } = presentation;
    try {
      const ground = runtime.terrain.surfaceHeight(aircraft.position.x, aircraft.position.z) ?? 0;
      aircraft.position.y = ground + 8;
      aircraft.armor = 0;

      visuals.update(snapshot, 0, 0, 0, response('destroyed', 0, true));
      expect(root.position.y).toBeCloseTo(ground + 1.1);
    } finally {
      presentation.dispose();
    }
  }, 30_000);
});
