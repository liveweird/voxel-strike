import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CONTRACT_FORMAT_VERSION, assertContract, type SortieCommand } from '@voxel-strike/contracts';
import { DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { replaySignature } from './replay-signature.test-helper.js';
import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';
import { createTestSortieVisuals } from './sortie-model-test-helpers';

const REFERENCE_SEED = 41;
const SAVED_AT = '2026-12-27T18:00:00Z';

function defenseState(runtime: SortieRuntime) {
  const { combat } = runtime.snapshot;
  if (!('defense' in combat) || !combat.defense) throw new Error('Expected a relay defense assignment.');
  return combat.defense;
}

function approachWithoutFiring(runtime: SortieRuntime): SortieCommand {
  const { position: target } = runtime.generated.combat.defense!;
  const { combat } = runtime.snapshot;
  const dx = target.x - combat.flight.position.x;
  const dz = target.z - combat.flight.position.z;
  const distance = Math.hypot(dx, dz);
  const approach = defenseState(runtime).phase === 'ready' && distance > 0;
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    playerId: combat.flight.playerId,
    tick: combat.tick + 1,
    input: {
      aimPoint: null,
      flight: {
        move: approach ? { x: dx / distance, z: dz / distance } : { x: 0, z: 0 },
        aim: { x: 0, z: 0 },
        hover: false,
        firePrimary: false,
        fireSecondary: false,
        interact: false,
      },
    },
  };
}

describe('seeded timed defense', () => {
  it('restores a moving wave exactly and secures the relay through extraction', async () => {
    const original = createLatestSortieRuntime(
      REFERENCE_SEED,
      'veteran',
      DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
    );
    const authored = original.generated.combat.defense!;
    const waveIds = new Set(authored.waves.flatMap(({ threatIds }) => threatIds));
    const raiders = (runtime: SortieRuntime) =>
      runtime.snapshot.combat.threats.filter(({ id }) => waveIds.has(id));
    const initialActorCount = original.snapshot.combat.threats.length;
    const deployment = original.snapshot;
    const objective = original.generated.mission.objectives.find(({ type }) => type === 'defend')!;

    expect(defenseState(original).phase).toBe('ready');
    expect(raiders(original)).toHaveLength(0);
    while (
      original.snapshot.status === 'active' &&
      original.snapshot.combat.tick < 600 &&
      defenseState(original).ticksRemaining > authored.durationTicks - 30
    ) {
      original.step(approachWithoutFiring(original));
    }
    expect(defenseState(original)).toMatchObject({ phase: 'active', wavesArrived: 1 });
    const liveRaider = raiders(original).find(({ armor }) => armor > 0)!;
    expect(liveRaider).toBeDefined();
    expect(liveRaider.position).not.toEqual(
      original.generated.combat.threats?.find(({ id }) => id === liveRaider.id)?.position,
    );
    assertContract('SortieSnapshot', original.snapshot);
    const midWave = original.snapshot;

    const restored = restoreSortie(JSON.parse(JSON.stringify(original.getSave(SAVED_AT))));
    expect(restored.snapshot).toEqual(original.snapshot);
    const tickAtStart =
      original.snapshot.combat.tick - (authored.durationTicks - defenseState(original).ticksRemaining);
    const completions: number[] = [];
    let peakActors = initialActorCount;
    let peakRaiders = 0;
    const pairedFlight: SortieRuntime = {
      descriptor: original.descriptor,
      generated: original.generated,
      terrain: original.terrain,
      get snapshot() {
        return original.snapshot;
      },
      get removedVoxels() {
        return original.removedVoxels;
      },
      getAirfieldResponse: () => original.getAirfieldResponse(),
      getClearance: () => original.getClearance(),
      getSave: (savedAt) => original.getSave(savedAt),
      step(command) {
        const frame = original.step(command);
        expect(restored.step(command)).toEqual(frame);
        peakActors = Math.max(peakActors, frame.snapshot.combat.threats.length);
        peakRaiders = Math.max(peakRaiders, raiders(original).length);
        for (const event of frame.events) {
          if (event.type === 'objective-completed' && event.objectiveId === objective.id) {
            completions.push(event.tick);
          }
        }
        return frame;
      },
    };
    const { metrics } = flyReferenceSortie(pairedFlight);
    expect(original.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
    expect(defenseState(restored)).toMatchObject({
      phase: 'held',
      wavesArrived: 3,
      ticksRemaining: 0,
      nextWaveTicks: null,
    });
    expect(defenseState(restored).targetHealth).toBeGreaterThan(0);
    assertContract('SortieSnapshot', restored.snapshot);
    expect(completions).toEqual([tickAtStart + authored.durationTicks]);
    expect(peakRaiders).toBe(6);
    expect(peakActors).toBe(initialActorCount + 6);
    expect(restored.getSave(SAVED_AT)).toEqual(original.getSave(SAVED_AT));
    expect(replaySignature(restored)).toEqual(replaySignature(original));

    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const visuals = await createTestSortieVisuals(scene, shadows, restored.generated);
    try {
      const raiderViews = [...waveIds].map((id) => scene.getTransformNodeByName(id)!);
      visuals.update(deployment, 0, 0);
      expect(raiderViews.every((view) => !view.isEnabled())).toBe(true);
      visuals.update(midWave, 0, 0);
      expect(raiderViews.filter((view) => view.isEnabled())).toHaveLength(2);
      visuals.update(restored.snapshot, 0, 0);
      expect(raiderViews.filter((view) => view.isEnabled())).toHaveLength(6);
      const waveMeshes = raiderViews.flatMap((view) => view.getChildMeshes());
      const relayMeshes = scene.getTransformNodeByName('allied-relay')!.getChildMeshes();
      expect([...waveMeshes, ...relayMeshes]).toHaveLength(28);
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  }, 120_000);

  it('loses the relay if the player leaves all waves unopposed', () => {
    const runtime = createLatestSortieRuntime(
      REFERENCE_SEED,
      'relaxed',
      DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
    );
    const objective = runtime.generated.mission.objectives.find(({ type }) => type === 'defend')!;
    let failureTick: number | undefined;
    while (runtime.snapshot.status === 'active' && runtime.snapshot.combat.tick < 2_500) {
      const frame = runtime.step(approachWithoutFiring(runtime));
      for (const event of frame.events) {
        if (event.type !== 'objective-failed') continue;
        expect(event).toMatchObject({ objectiveId: objective.id, reason: 'target-lost' });
        failureTick = event.tick;
      }
    }
    expect(runtime.snapshot.status, JSON.stringify(defenseState(runtime))).toBe('failed');
    expect(failureTick).toBe(runtime.snapshot.combat.tick);
    expect(defenseState(runtime)).toMatchObject({ phase: 'lost', targetHealth: 0, nextWaveTicks: null });
    assertContract('SortieSnapshot', runtime.snapshot);
    expect(restoreSortie(runtime.getSave(SAVED_AT)).snapshot).toEqual(runtime.snapshot);
  }, 120_000);
});
