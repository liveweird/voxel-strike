import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { normalizedSignature, replaySignature } from './replay-signature.test-helper';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';
import { createWarehouseImpactApproach, flightInput, run, step } from './sortie-collision.test-helper';

const FALSE_STOP_TARGET = { x: 115.25, z: 80.75 };
const COLLISION_GOLDENS = {
  '1.6.0': {
    damage: 5,
    save: {
      digest: 'e6f1905dc6a90285f4b156f370363a179574c7cb50e916c0078235a72de26966',
      tick: 1265,
      position: { x: 33.647273, y: 11.63, z: 98.616866 },
      velocity: { x: 0, y: 6.9, z: 2.298333 },
      armor: 47,
      worldHash: 78_375_617,
    },
    continued: {
      digest: '5a4c2936ad517b5121ca6cf266ec3144c7cfe4484bacbb5f6a29ab950bdc1bdf',
      tick: 1294,
      position: { x: 33.647273, y: 16.221667, z: 98.036061 },
      velocity: { x: 0, y: 10, z: -4.468333 },
      armor: 47,
      worldHash: 78_375_617,
    },
  },
  '1.7.0': {
    damage: 5,
    save: {
      digest: '4b574ec386c3a117a04cc27106d87f57a77880dd542141f22d8a86c2ec5db693',
      tick: 1265,
      position: { x: 33.647273, y: 11.88, z: 98.616866 },
      velocity: { x: 0, y: 6.9, z: 2.298333 },
      armor: 47,
      worldHash: 2_568_136_679,
    },
    continued: {
      digest: '812d149b89e92933e94252bd3db6dece79a8abfac3333049e9234979071a02db',
      tick: 1294,
      position: { x: 33.647273, y: 16.471667, z: 98.036061 },
      velocity: { x: 0, y: 10, z: -4.468333 },
      armor: 47,
      worldHash: 2_568_136_679,
    },
  },
} as const;

describe.each(['1.6.0', '1.7.0'] as const)('collision sortie generator %s', (generatorVersion) => {
  it('does not mistake cruise clearance above the service shelter for a collision', () => {
    const runtime = createSortieRuntimeFromDescriptor({
      ...latestSortieDescriptor(43, 'relaxed', generatorVersion),
      rulesVersion: '1.4.0',
    });
    const start = runtime.snapshot.combat.flight.position;
    const magnitude = Math.hypot(FALSE_STOP_TARGET.x - start.x, FALSE_STOP_TARGET.z - start.z);
    const direction = {
      x: (FALSE_STOP_TARGET.x - start.x) / magnitude,
      z: (FALSE_STOP_TARGET.z - start.z) / magnitude,
    };
    const input = flightInput(direction);
    const initialArmor = runtime.snapshot.combat.resources.armor;

    run(runtime, 160, input);

    const flight = runtime.snapshot.combat.flight;
    expect(Math.hypot(flight.velocity.x, flight.velocity.z)).toBeGreaterThan(20);
    expect(flight.position.z).toBeLessThan(FALSE_STOP_TARGET.z);
    expect(runtime.snapshot.combat.resources.armor).toBe(initialArmor);
  }, 120_000);

  it('rebounds from the occupied warehouse wall, damages armor and restores collision grace', () => {
    const { runtime, wall } = createWarehouseImpactApproach(generatorVersion);
    const beforeImpactArmor = runtime.snapshot.combat.resources.armor;
    expect(beforeImpactArmor).toBe(52);
    const towardWall = flightInput({ x: 0, z: -1 });
    const runUp = structuredClone(runtime.snapshot.combat.flight);
    let impactTick = 0;
    let impactDamage = 0;
    for (let index = 0; index < 90; index += 1) {
      const frame = step(runtime, towardWall);
      const velocity = frame.snapshot.combat.flight.velocity;
      const damage = frame.events.find(
        (event) =>
          event.type === 'damage-applied' && event.targetId === runtime.snapshot.combat.flight.playerId,
      );
      if (damage?.type !== 'damage-applied' || velocity.z <= 0) continue;
      impactTick = frame.snapshot.combat.tick;
      impactDamage = damage.amount;
      expect(damage.amount).toBeGreaterThan(0);
      expect(damage.amount).toBeLessThanOrEqual(40);
      expect(frame.snapshot.combat.resources.armor).toBe(beforeImpactArmor - damage.amount);
      expect(frame.snapshot.combat.flight.position.z).toBeGreaterThanOrEqual(wall.maxZ + 2.6);
      break;
    }
    if (impactTick === 0) {
      throw new Error(
        JSON.stringify({
          runUp,
          final: runtime.snapshot.combat.flight,
          armor: runtime.snapshot.combat.resources.armor,
          wall,
        }),
      );
    }

    const savedAt = '2026-12-19T23:00:00.000Z';
    const save = runtime.getSave(savedAt);
    const restored = restoreSortie(save);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.getSave(savedAt)).toEqual(save);
    const saveEvidence = collisionEvidence(runtime);

    const armorAfterImpact = runtime.snapshot.combat.resources.armor;
    for (let index = 1; index < 30; index += 1) {
      const originalFrame = step(runtime, towardWall);
      const restoredFrame = step(restored, towardWall);
      expect(restoredFrame).toEqual(originalFrame);
      expect(restored.snapshot).toEqual(runtime.snapshot);
      expect(runtime.snapshot.combat.resources.armor).toBe(armorAfterImpact);
    }
    expect(runtime.snapshot.combat.tick).toBe(impactTick + 29);
    expect(restored.getSave(savedAt)).toEqual(runtime.getSave(savedAt));
    expect({
      damage: impactDamage,
      save: saveEvidence,
      continued: collisionEvidence(runtime),
    }).toEqual(COLLISION_GOLDENS[generatorVersion]);
  }, 120_000);
});

function collisionEvidence(runtime: SortieRuntime) {
  const signature = normalizedSignature(replaySignature(runtime));
  const combat = runtime.snapshot.combat;
  return {
    digest: createHash('sha256').update(JSON.stringify(signature)).digest('hex'),
    tick: combat.tick,
    position: roundedVector(combat.flight.position),
    velocity: roundedVector(combat.flight.velocity),
    armor: combat.resources.armor,
    worldHash: replaySignature(runtime).worldHash,
  };
}

function roundedVector(vector: Readonly<{ x: number; y: number; z: number }>) {
  return { x: round(vector.x), y: round(vector.y), z: round(vector.z) };
}

function round(value: number): number {
  return Number(value.toFixed(6));
}
