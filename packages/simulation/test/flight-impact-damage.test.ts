import { describe, expect, it } from 'vitest';
import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type FlightInput,
  type SortieCommand,
} from '@voxel-strike/contracts';
import { VoxelWorld, surfaceHeight, sweepVoxelBox, traceSegment, type VoxelSize } from '@voxel-strike/voxels';

import {
  COLLISION_FLIGHT_CONFIG,
  STABILIZED_COLLISION_FLIGHT_CONFIG,
  COLLISION_DAMAGE_CONFIG,
  DEFAULT_COMBAT_CONFIG,
  createCombatSession,
  type CombatEnvironment,
} from '../src/index.js';

const PLAYER = 'pilot-one';
const COMMAND: FlightInput = {
  move: { x: 1, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

function createWall(size: VoxelSize, armor = 100, flight = COLLISION_FLIGHT_CONFIG) {
  const world = new VoxelWorld({
    dimensions: { x: 40 / size, y: 32 / size, z: 40 / size },
    voxelSize: size,
    materials: [
      {
        formatVersion: CONTRACT_FORMAT_VERSION,
        id: 1,
        key: 'wall',
        solid: true,
        blastResistance: 0,
        color: { r: 0.5, g: 0.5, b: 0.5, a: 1 },
      },
    ],
  });
  const edits = [];
  for (let y = 0; y < 32 / size; y += 1) {
    for (let z = 10 / size; z < 30 / size; z += 1) {
      edits.push({ coordinate: { x: 16 / size, y, z }, materialId: 1 });
    }
  }
  world.applyEdits(edits);
  const environment: CombatEnvironment = {
    bounds: { minX: 0, maxX: 40, minZ: 0, maxZ: 40 },
    terrainCellSize: size,
    surfaceHeight: (x, z) => surfaceHeight(world, x, z),
    sweepTerrain: (start, end, halfExtents, contactPolicy) =>
      sweepVoxelBox(world, start, end, halfExtents, contactPolicy),
    traceTerrain: (start, end) => traceSegment(world, start, end),
    destroyTerrain: () => {
      throw new Error('No weapons expected in this impact scenario.');
    },
    continueDestruction: () => undefined,
  };
  const resources = { armor, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 };
  const session = createCombatSession(
    {
      playerId: PLAYER,
      flightSpawn: { playerId: PLAYER, position: { x: 6, y: 9, z: 20 } },
      resources,
      resourceCapacities: { ...resources, armor: 100 },
    },
    environment,
    {
      ...DEFAULT_COMBAT_CONFIG,
      flight,
      collisionDamage: COLLISION_DAMAGE_CONFIG,
    },
  );
  return { session, world, environment };
}

function command(tick: number, overrides: Partial<FlightInput> = {}): SortieCommand {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    playerId: PLAYER,
    tick,
    input: { flight: { ...COMMAND, ...overrides }, aimPoint: null },
  };
}

describe('aircraft contact damage', () => {
  it.each([
    [0.5, 'legacy', COLLISION_FLIGHT_CONFIG],
    [0.25, 'legacy', COLLISION_FLIGHT_CONFIG],
    [0.5, 'stable', STABILIZED_COLLISION_FLIGHT_CONFIG],
    [0.25, 'stable', STABILIZED_COLLISION_FLIGHT_CONFIG],
  ] as const)('deflects and damages armor against an occupied %s-unit wall (%s)', (size, _policy, flight) => {
    const { session } = createWall(size, 100, flight);
    let impactTick = 0;
    for (let tick = 1; tick <= 180; tick += 1) {
      const frame = session.step(command(tick));
      const damage = frame.events.find((event) => event.type === 'damage-applied');
      if (!damage) continue;
      expect(damage).toMatchObject({ type: 'damage-applied', targetId: PLAYER, tick, sequence: 0 });
      expect(validateContract('CombatEvent', damage)).toBe(true);
      expect(damage.amount).toBeGreaterThan(0);
      expect(damage.amount).toBeLessThanOrEqual(COLLISION_DAMAGE_CONFIG.maxDamage);
      expect(frame.snapshot.resources.armor).toBe(100 - damage.amount);
      expect(frame.snapshot.flight.velocity.x).toBeLessThan(0);
      expect(
        frame.snapshot.flight.position.x + COLLISION_FLIGHT_CONFIG.collision!.halfExtents.x,
      ).toBeLessThanOrEqual(16 + 1e-8);
      impactTick = tick;
      break;
    }
    expect(impactTick).toBeGreaterThan(0);
    const armor = session.getSnapshot().resources.armor;
    for (let tick = impactTick + 1; tick < impactTick + COLLISION_DAMAGE_CONFIG.graceTicks; tick += 1) {
      const frame = session.step(command(tick));
      expect(frame.snapshot.resources.armor).toBe(armor);
      expect(frame.events.some((event) => event.type === 'damage-applied')).toBe(false);
    }
  });

  it('keeps deliberate low-hover scraping harmless and avoids damage from a map edge', () => {
    const { session } = createWall(0.5);
    for (let tick = 1; tick <= 240; tick += 1) {
      session.step(command(tick, { hover: true }));
    }
    expect(session.getSnapshot().resources.armor).toBe(100);

    const boundary = createWall(0.5).session;
    for (let tick = 1; tick <= 120; tick += 1) {
      boundary.step(command(tick, { move: { x: -1, z: 0 } }));
    }
    expect(boundary.getSnapshot().resources.armor).toBe(100);
  });

  it('uses the existing combat failure flow for a fatal impact', () => {
    const { session } = createWall(0.5, 1);
    let failed = false;
    for (let tick = 1; tick <= 180; tick += 1) {
      const frame = session.step(command(tick));
      if (frame.snapshot.status !== 'failed') continue;
      expect(frame.snapshot.failureReason).toBe('armor-depleted');
      expect(frame.snapshot.resources.armor).toBe(0);
      expect(frame.events.map((event) => event.type)).toEqual([
        'damage-applied',
        'actor-destroyed',
        'sortie-failed',
      ]);
      failed = true;
      break;
    }
    expect(failed).toBe(true);
  });
});
