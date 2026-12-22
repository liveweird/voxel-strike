import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import {
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
} from '@voxel-strike/generation';
import { findWeaponImpact } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';
import { flyReferenceSortie } from './sortie-balance-pilot';
import { igniteNearestExplosive } from './explosive-chain-pilot';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import {
  LARGE_OPERATIONS_SORTIE_RULES_VERSION,
  latestSortieDescriptor,
  resolveSortieRules,
} from './sortie-rules';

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

function step(runtime: SortieRuntime, input: SortieCommand['input'] = IDLE) {
  return runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}

function direction(from: WorldVector3, to: WorldVector3) {
  const x = to.x - from.x,
    z = to.z - from.z,
    distance = Math.hypot(x, z);
  return distance > 0 ? { x: x / distance, z: z / distance } : { x: 0, z: 0 };
}

describe('experimental large battlefield ordinary commands', () => {
  it('completes checkpoint operations and neutralizes nearby optional defenders', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(42, 'standard', LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION),
    );
    const checkpoints = runtime.snapshot.combat.threats.filter(({ id }) =>
      id.startsWith('large-checkpoint-'),
    );
    const requiredTargetIds = new Set(
      runtime.generated.mission.objectives.flatMap((objective) =>
        objective.type === 'destroy' ? objective.targetIds : [],
      ),
    );

    expect(runtime.descriptor.rulesVersion).toBe(LARGE_OPERATIONS_SORTIE_RULES_VERSION);
    expect(checkpoints.length).toBeGreaterThan(0);
    expect(checkpoints.every(({ id }) => !requiredTargetIds.has(id))).toBe(true);

    const { metrics } = flyReferenceSortie(runtime);

    expect(runtime.snapshot.status, JSON.stringify({ metrics, snapshot: runtime.snapshot })).toBe(
      'succeeded',
    );
    expect(
      runtime.snapshot.combat.threats.some(
        ({ id, armor }) => id.startsWith('large-checkpoint-') && armor === 0,
      ),
    ).toBe(true);
    expect(metrics.armorRemaining).toBeGreaterThan(0);
    expect(metrics.fuelRemaining).toBeGreaterThan(0);
  }, 240_000);

  it.each([
    [0, 'relaxed'],
    [42, 'standard'],
    [0xffff_ffff, 'veteran'],
  ] as const)(
    'completes large seed %i on %s using the operation pilot',
    (seed, difficulty) => {
      const runtime = createSortieRuntimeFromDescriptor(
        latestSortieDescriptor(seed, difficulty, LARGE_DESERT_FINE_GENERATOR_VERSION),
      );
      expect(runtime.descriptor.rulesVersion).toBe('1.15.0');
      expect(runtime.generated.mission.worldSize).toEqual({ x: 512, y: 32, z: 512 });
      const farSite = runtime.generated.installations?.some(
        ({ position }) => position.x > 256 || position.z > 256,
      );
      expect(farSite).toBe(true);
      const { metrics } = flyReferenceSortie(runtime);
      expect(runtime.snapshot.status, JSON.stringify({ metrics, snapshot: runtime.snapshot })).toBe(
        'succeeded',
      );
      expect(runtime.snapshot.objectives).toHaveLength(4);
      expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    240_000,
  );

  it('detonates a generated far-world explosive pair through ordinary commands', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(0, 'relaxed', LARGE_DESERT_FINE_GENERATOR_VERSION),
    );
    const ignition = igniteNearestExplosive(runtime);
    expect(ignition.partnerId).toBeDefined();
    for (let tick = 0; tick < 192 && runtime.snapshot.status === 'active'; tick += 1) step(runtime);
    const combat = runtime.snapshot.combat;
    if (combat.formatVersion !== '3.0.0') throw new Error('Expected explosive combat snapshot.');
    expect(combat.explosives.find(({ id }) => id === ignition.ignitedId)?.status).toBe('detonated');
    expect(combat.explosives.find(({ id }) => id === ignition.partnerId)?.status).toBe('detonated');
  }, 120_000);

  it('damages a real distant installation structure and restores its render and collision geometry', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(8, 'relaxed', LARGE_DESERT_FINE_GENERATOR_VERSION),
    );
    const { world, structures, installations } = runtime.generated;
    const site = installations?.find(({ position }) => position.x > 288 || position.z > 288);
    if (!site) throw new Error('Expected an installation beyond the old battlefield extent.');
    const candidates = structures.filter(({ id }) => site.structureIds.includes(id));
    const targetCells = candidates.flatMap(({ cells }) => cells.filter((_, index) => index % 100 === 0));
    const points = targetCells
      .map(({ x, y, z }) => ({
        x: (x + 0.5) * world.voxelSize,
        y: (y + 0.5) * world.voxelSize,
        z: (z + 0.5) * world.voxelSize,
      }))
      .filter(({ x, z }) => x > 256 || z > 256);
    expect(points.length).toBeGreaterThan(0);
    const owned = new Set(candidates.flatMap(({ cells }) => cells.map(({ x, y, z }) => `${x},${y},${z}`)));
    let shot: { aimPoint: WorldVector3; voxel: { x: number; y: number; z: number } } | undefined;
    for (let tick = 0; tick < 2400 && !shot && runtime.snapshot.status === 'active'; tick += 1) {
      const position = runtime.snapshot.combat.flight.position;
      if (tick % 10 === 0) {
        const origin = {
          ...position,
          y: position.y + resolveSortieRules(runtime.descriptor).combat.muzzleOffsetY,
        };
        for (const point of points) {
          const distance = Math.hypot(point.x - origin.x, point.y - origin.y, point.z - origin.z);
          if (distance < 12 || distance > 42) continue;
          const trace = runtime.terrain.traceTerrain(origin, point);
          const impact = findWeaponImpact(runtime.terrain, origin, point, runtime.snapshot.combat.threats);
          if (
            trace &&
            impact?.kind === 'terrain' &&
            owned.has(`${trace.voxel.x},${trace.voxel.y},${trace.voxel.z}`)
          ) {
            shot = { aimPoint: point, voxel: trace.voxel };
            break;
          }
        }
      }
      if (!shot)
        step(runtime, { ...IDLE, flight: { ...IDLE.flight, move: direction(position, site.position) } });
    }
    if (!shot) throw new Error('No visible distant installation cell reached with ordinary flight.');
    const { voxel } = shot;
    expect(voxel.x * world.voxelSize > 256 || voxel.z * world.voxelSize > 256).toBe(true);
    const chunk = `${Math.floor(voxel.x / world.chunkSize)},${Math.floor(voxel.y / world.chunkSize)},${Math.floor(voxel.z / world.chunkSize)}`;
    const initialMesh = runtime.terrain.meshChunk(chunk);
    const initialCollision = runtime.terrain.meshCollisionChunk(chunk);
    const position = runtime.snapshot.combat.flight.position;
    step(runtime, {
      ...IDLE,
      flight: { ...IDLE.flight, aim: direction(position, shot.aimPoint), fireSecondary: true },
      aimPoint: shot.aimPoint,
    });
    for (let tick = 0; tick < 120 && world.getVoxel(voxel.x, voxel.y, voxel.z) !== 0; tick += 1)
      step(runtime);
    expect(world.getVoxel(voxel.x, voxel.y, voxel.z)).toBe(0);
    expect(runtime.terrain.meshChunk(chunk).positions).not.toEqual(initialMesh.positions);
    expect(runtime.terrain.meshCollisionChunk(chunk).positions).not.toEqual(initialCollision.positions);
    const save = runtime.getSave('2026-12-22T00:00:00.000Z');
    const restored = restoreSortie(save);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    expect(restored.terrain.meshChunk(chunk)).toEqual(runtime.terrain.meshChunk(chunk));
    expect(restored.terrain.meshCollisionChunk(chunk)).toEqual(runtime.terrain.meshCollisionChunk(chunk));
    for (let tick = 0; tick < 30; tick += 1) {
      step(runtime);
      step(restored);
    }
    expect(restored.snapshot).toEqual(runtime.snapshot);
  }, 240_000);
});
