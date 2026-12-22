import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { findWeaponImpact, roadConvoyPointAtDistance } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';
import { flyReferenceSortie } from './sortie-balance-pilot';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor, resolveSortieRules } from './sortie-rules';

const IDLE: SortieCommand['input'] = {
  flight: {
    move: { x: 0, z: 0 },
    aim: { x: 0, z: 0 },
    hover: false,
    firePrimary: false,
    fireSecondary: false,
    interact: false,
  },
  aimPoint: null,
};

function advance(runtime: SortieRuntime, steps: number): void {
  for (let i = 0; i < steps; i += 1) {
    runtime.step({
      formatVersion: CONTRACT_FORMAT_VERSION,
      type: 'sortie-input',
      tick: runtime.snapshot.combat.tick + 1,
      playerId: runtime.snapshot.combat.flight.playerId,
      input: IDLE,
    });
  }
}

describe('versioned optional road convoy runtime', () => {
  it('moves actors through ordinary ticks and restores the exact continuation from a portable record', () => {
    const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(0, 'relaxed', '1.44.0'));
    const routes = runtime.generated.combat.roadRoutes ?? [];
    const convoy =
      runtime.generated.combat.threats?.filter(({ roadTravel }) => roadTravel !== undefined) ?? [];
    expect(routes).toHaveLength(1);
    expect(convoy.length).toBeGreaterThanOrEqual(2);
    expect(convoy.length).toBeLessThanOrEqual(3);
    const requiredIds = new Set(
      runtime.generated.mission.objectives.flatMap((objective) =>
        objective.type === 'destroy' ? objective.targetIds : [],
      ),
    );
    expect(convoy.every(({ id }) => !requiredIds.has(id))).toBe(true);
    const route = routes[0]!;
    const leader = convoy.reduce((first, second) =>
      first.roadTravel!.initialDistance > second.roadTravel!.initialDistance ? first : second,
    );
    const before = runtime.snapshot.combat.threats.find(({ id }) => id === leader.id)!;
    advance(runtime, 240);
    const after = runtime.snapshot.combat.threats.find(({ id }) => id === leader.id)!;
    const expected = roadConvoyPointAtDistance(
      route,
      leader.roadTravel!.initialDistance + 240 * route.speedPerTick,
    );
    expect(Math.hypot(after.position.x - expected.x, after.position.z - expected.z)).toBeLessThan(0.1);
    expect(after.position).not.toEqual(before.position);
    const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
    expect(restored.snapshot).toEqual(runtime.snapshot);
    const routeLength = route.waypoints
      .slice(1)
      .reduce(
        (sum, point, index) =>
          sum + Math.hypot(point.x - route.waypoints[index]!.x, point.z - route.waypoints[index]!.z),
        0,
      );
    const steps = Math.ceil(routeLength / route.speedPerTick) + 60;
    advance(runtime, steps);
    advance(restored, steps);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    const end = route.waypoints.at(-1)!;
    const arrived = runtime.snapshot.combat.threats.find(({ id }) => id === leader.id)!;
    expect(arrived.armor).toBeGreaterThan(0);
    expect(Math.hypot(arrived.position.x - end.x, arrived.position.z - end.z)).toBeLessThan(0.1);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
  }, 120_000);

  it('interdicts a generated convoy crossing using ordinary flight and rocket commands', () => {
    const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(0, 'relaxed', '1.44.0'));
    const route = runtime.generated.combat.roadRoutes![0]!;
    const bridge = runtime.generated.structures.find(({ id }) => id === 'water-bridge-01');
    if (!bridge) throw new Error('Expected actual river bridge');
    const target = { x: 116.6705, y: 4.5, z: 100.4924 };
    const { voxelSize } = runtime.generated.world;
    const topCells = bridge.cells
      .map(({ x, y, z }) => ({
        x: (x + 0.5) * voxelSize,
        y: (y + 0.5) * voxelSize,
        z: (z + 0.5) * voxelSize,
      }))
      .filter(
        (point) =>
          Math.hypot(point.x - target.x, point.z - target.z) < 1.5 &&
          runtime.terrain.surfaceHeight(point.x, point.z) === point.y + voxelSize / 2,
      );
    expect(topCells.length).toBeGreaterThan(0);
    const convoy = new Set(
      (runtime.generated.combat.threats ?? [])
        .filter(({ roadTravel }) => roadTravel?.routeId === route.id)
        .map(({ id }) => id),
    );
    let fired = false;
    let revealed: WorldVector3 | undefined;
    const direction = (from: WorldVector3, to: WorldVector3) => {
      const x = to.x - from.x,
        z = to.z - from.z,
        distance = Math.hypot(x, z);
      return distance > 0 ? { x: x / distance, z: z / distance } : { x: 0, z: 0 };
    };
    for (let tick = 0; tick < 600 && runtime.snapshot.status === 'active' && !revealed; tick += 1) {
      const position = runtime.snapshot.combat.flight.position;
      const origin = {
        ...position,
        y: position.y + resolveSortieRules(runtime.descriptor).combat.muzzleOffsetY,
      };
      const shot = topCells.find((point) => {
        const distance = Math.hypot(point.x - origin.x, point.y - origin.y, point.z - origin.z);
        if (distance < 10 || distance > 85) return false;
        const hit = findWeaponImpact(runtime.terrain, origin, point, runtime.snapshot.combat.threats);
        return (
          hit?.kind === 'terrain' &&
          Math.hypot(hit.point.x - point.x, hit.point.y - point.y, hit.point.z - point.z) < 1
        );
      });
      const input: SortieCommand['input'] = {
        ...IDLE,
        flight: {
          ...IDLE.flight,
          move: shot ? { x: 0, z: 0 } : direction(position, target),
          aim: shot ? direction(position, shot) : { x: 0, z: 0 },
          fireSecondary: shot !== undefined,
        },
        aimPoint: shot ?? null,
      };
      if (shot) fired = true;
      runtime.step({
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'sortie-input',
        tick: runtime.snapshot.combat.tick + 1,
        playerId: runtime.snapshot.combat.flight.playerId,
        input,
      });
      revealed = topCells.find(
        (point) => runtime.terrain.waterSurfaceHeight?.(point.x, point.z) !== undefined,
      );
    }
    expect(fired).toBe(true);
    expect(revealed).toBeDefined();
    const afterDamage = runtime.snapshot.combat.threats.filter(({ id }) => convoy.has(id));
    advance(runtime, 240);
    const afterWait = runtime.snapshot.combat.threats.filter(({ id }) => convoy.has(id));
    // At least one vehicle must stop approaching the damaged crossing or be destroyed by support loss.
    const obstructed = afterWait.some(
      (vehicle, index) =>
        vehicle.armor === 0 ||
        Math.hypot(
          vehicle.position.x - afterDamage[index]!.position.x,
          vehicle.position.z - afterDamage[index]!.position.z,
        ) < 8,
    );
    expect(obstructed).toBe(true);
    const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    advance(runtime, 60);
    advance(restored, 60);
    expect(restored.snapshot).toEqual(runtime.snapshot);
  }, 120_000);

  it.each([
    ['standard', '1.44.0'],
    ['veteran', '1.44.0'],
    ['veteran', '1.45.0'],
    ['veteran', '1.47.0'],
  ] as const)(
    'responds to sustained convoy fire at seed 8 on %s in generator %s and extracts',
    (difficulty, generatorVersion) => {
      const runtime = createSortieRuntimeFromDescriptor(
        latestSortieDescriptor(8, difficulty, generatorVersion),
      );
      const { metrics } = flyReferenceSortie(runtime);
      expect(runtime.snapshot.status).toBe('succeeded');
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(
        runtime.snapshot.combat.threats
          .filter(({ id }) => id.startsWith('road-convoy-'))
          .every(({ armor }) => armor === 0),
      ).toBe(true);
    },
    120_000,
  );

  it.each([
    [8, 'relaxed', '1.44.0', false],
    [42, 'standard', '1.45.0', true],
    [43, 'standard', '1.46.0', false],
    [67, 'veteran', '1.47.0', true],
  ] as const)(
    'extracts seed %i on %s with optional convoys in generator %s',
    (seed, difficulty, generator, expectConvoySurvivor) => {
      const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(seed, difficulty, generator));
      const convoyIds = new Set(
        (runtime.generated.combat.threats ?? [])
          .filter(({ roadTravel }) => roadTravel !== undefined)
          .map(({ id }) => id),
      );
      expect(convoyIds.size).toBeGreaterThanOrEqual(2);
      const completed = flyReferenceSortie(runtime).runtime;
      expect(completed.snapshot.status).toBe('succeeded');
      expect(completed.snapshot.objectives).toHaveLength(4);
      expect(completed.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      if (expectConvoySurvivor) {
        expect(
          completed.snapshot.combat.threats.some(({ id, armor }) => convoyIds.has(id) && armor > 0),
        ).toBe(true);
      }
    },
    180_000,
  );
});
