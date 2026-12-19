import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { validateContract, type FlightInput, type FlightSnapshot } from '@voxel-strike/contracts';
import {
  DEFAULT_FLIGHT_CONFIG,
  createFlightSnapshot,
  getFlightClearance,
  stepFlight,
  type FlightEnvironment,
} from '../src/index.js';

const idleInput: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

const flatEnvironment: FlightEnvironment = {
  bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
  surfaceHeight: () => 0,
};

function input(overrides: Partial<FlightInput>): FlightInput {
  return { ...idleInput, ...overrides };
}

function advance(
  initial: FlightSnapshot,
  command: FlightInput,
  ticks: number,
  environment = flatEnvironment,
): FlightSnapshot {
  let current = initial;
  for (let tick = 0; tick < ticks; tick += 1) {
    current = stepFlight(current, command, environment);
  }
  return current;
}

describe('fixed-tick flight', () => {
  it('creates a normalized, safely elevated snapshot without changing the requested X/Z', () => {
    const terrain: FlightEnvironment = {
      bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
      surfaceHeight: (x) => (x >= 1 ? 4 : 0),
    };

    const snapshot = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: -10, z: 0 }, yawRadians: Math.PI * 3 },
      terrain,
    );

    expect(snapshot.position).toEqual({ x: 0, y: 4 + DEFAULT_FLIGHT_CONFIG.normalClearance, z: 0 });
    expect(snapshot.velocity).toEqual({ x: 0, y: 0, z: 0 });
    expect(snapshot.yawRadians).toBeCloseTo(-Math.PI);
    expect(snapshot.aimRadians).toBeCloseTo(-Math.PI);
  });

  it('uses the bounded simulation floor for an empty voxel column', () => {
    const emptyEnvironment: FlightEnvironment = {
      bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
      surfaceHeight: () => undefined,
    };

    const snapshot = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: -50, z: 0 } },
      emptyEnvironment,
    );

    expect(snapshot.position.y).toBe(DEFAULT_FLIGHT_CONFIG.normalClearance);
  });

  it('reports clearance over every occupied rotor-footprint column', () => {
    const terrain: FlightEnvironment = {
      bounds: { minX: 0, maxX: 30, minZ: 0, maxZ: 30 },
      surfaceHeight: (x, z) => (Math.floor(x) === 11 && Math.floor(z) === 12 ? 7 : 0),
    };
    const config = { ...DEFAULT_FLIGHT_CONFIG, footprintRadius: 3.75 };
    const snapshot = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 10, y: 0, z: 10 } },
      terrain,
      config,
    );
    expect(snapshot.position.y).toBe(7 + config.normalClearance);
    expect(getFlightClearance(snapshot, terrain, config)).toBe(config.normalClearance);
  });

  it.each([0.5, 0.25] as const)(
    'covers a %s-unit terrain column between legacy sample centers',
    (cellSize) => {
      const terrain: FlightEnvironment = {
        bounds: { minX: 0, maxX: 32, minZ: 0, maxZ: 32 },
        terrainCellSize: cellSize,
        surfaceHeight: (x, z) => (x >= 10 && x < 10 + cellSize && z >= 10 && z < 10 + cellSize ? 12 : 0),
      };
      const snapshot = createFlightSnapshot(
        { playerId: 'pilot-one', position: { x: 11, y: 0, z: 11 } },
        terrain,
      );
      expect(snapshot.position.y).toBe(12 + DEFAULT_FLIGHT_CONFIG.normalClearance);
      expect(getFlightClearance(snapshot, terrain)).toBe(DEFAULT_FLIGHT_CONFIG.normalClearance);
    },
  );

  it('publishes a valid snapshot contract and rejects an invalid player identity at spawn', () => {
    const snapshot = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: 10, z: 0 } },
      flatEnvironment,
    );

    expect(validateContract('FlightSnapshot', snapshot)).toBe(true);
    expect(() =>
      createFlightSnapshot({ playerId: 'Not a stable ID', position: { x: 0, y: 10, z: 0 } }, flatEnvironment),
    ).toThrow(/Invalid FlightSnapshot/);
  });

  it('covers every intersected voxel column under a fractional footprint', () => {
    const thinPost: FlightEnvironment = {
      bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
      surfaceHeight: (x, z) => (Math.floor(x) === 0 && Math.floor(z) === 0 ? 50 : 0),
    };

    const snapshot = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 1.15, y: 0, z: 1.15 } },
      thinPost,
    );

    expect(snapshot.position.y).toBe(50 + DEFAULT_FLIGHT_CONFIG.normalClearance);
  });

  it('normalizes diagonal input and never exceeds the configured horizontal speed', () => {
    const spawn = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: 10, z: 0 } },
      flatEnvironment,
    );
    const diagonal = advance(spawn, input({ move: { x: 1, z: 1 } }), 240);
    const cardinal = advance(spawn, input({ move: { x: 1, z: 0 } }), 240);
    const diagonalSpeed = Math.hypot(diagonal.velocity.x, diagonal.velocity.z);
    const cardinalSpeed = Math.hypot(cardinal.velocity.x, cardinal.velocity.z);

    expect(diagonalSpeed).toBeCloseTo(cardinalSpeed, 10);
    expect(diagonalSpeed).toBeLessThanOrEqual(DEFAULT_FLIGHT_CONFIG.maxHorizontalSpeed);
  });

  it('retains directional momentum while acceleration reverses it, then brakes at a bounded rate', () => {
    const spawn = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: 10, z: 0 } },
      flatEnvironment,
    );
    const moving = advance(spawn, input({ move: { x: 1, z: 0 } }), 20);
    const reversing = stepFlight(moving, input({ move: { x: -1, z: 0 } }), flatEnvironment);
    const braking = stepFlight(moving, idleInput, flatEnvironment);

    expect(reversing.velocity.x).toBeGreaterThan(0);
    expect(moving.velocity.x - reversing.velocity.x).toBeLessThanOrEqual(
      DEFAULT_FLIGHT_CONFIG.horizontalAcceleration / 60 + 1e-12,
    );
    expect(Math.hypot(braking.velocity.x, braking.velocity.z)).toBeLessThan(
      Math.hypot(moving.velocity.x, moving.velocity.z),
    );
    expect(moving.velocity.x - braking.velocity.x).toBeLessThanOrEqual(
      DEFAULT_FLIGHT_CONFIG.horizontalBraking / 60 + 1e-12,
    );
  });

  it('updates independent aim, retains it for zero aim, and turns across angle wrap', () => {
    const spawn = createFlightSnapshot(
      {
        playerId: 'pilot-one',
        position: { x: 0, y: 10, z: 0 },
        yawRadians: Math.PI - 0.01,
        aimRadians: Math.PI - 0.01,
      },
      flatEnvironment,
    );
    const aimed = stepFlight(
      spawn,
      input({ move: { x: 1, z: 0 }, aim: { x: -0.01, z: -1 } }),
      flatEnvironment,
    );
    const retained = stepFlight(aimed, input({ move: { x: 1, z: 0 } }), flatEnvironment);

    expect(aimed.aimRadians).toBeCloseTo(Math.atan2(-0.01, -1));
    expect(aimed.yawRadians).toBeLessThan(-3);
    expect(retained.aimRadians).toBe(aimed.aimRadians);
    expect(aimed.velocity.x).toBeGreaterThan(0);

    const boundedTurn = stepFlight(
      createFlightSnapshot({ playerId: 'pilot-two', position: { x: 0, y: 10, z: 0 } }, flatEnvironment),
      input({ aim: { x: -1, z: 0 } }),
      flatEnvironment,
    );
    expect(Math.abs(boundedTurn.yawRadians)).toBeLessThanOrEqual(
      DEFAULT_FLIGHT_CONFIG.yawRateRadiansPerSecond / 60 + 1e-12,
    );
  });

  it('brakes in hover mode and settles toward its lower safe clearance', () => {
    const spawn = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: 12, z: 0 } },
      flatEnvironment,
    );
    const moving = advance(spawn, input({ move: { x: 1, z: 0 } }), 60);
    const hovering = advance(moving, input({ hover: true }), 240);

    expect(Math.hypot(hovering.velocity.x, hovering.velocity.z)).toBeCloseTo(0);
    expect(hovering.position.y).toBeCloseTo(DEFAULT_FLIGHT_CONFIG.hoverClearance, 3);
    expect(hovering.hoverActive).toBe(true);
  });

  it('changes between hover and normal clearance without snapping vertical acceleration', () => {
    let snapshot = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: 12, z: 0 } },
      flatEnvironment,
    );
    const maximumVelocityDelta = DEFAULT_FLIGHT_CONFIG.verticalAcceleration / 60;

    for (let tick = 0; tick < 300; tick += 1) {
      const next = stepFlight(snapshot, input({ hover: true }), flatEnvironment);
      expect(Math.abs(next.velocity.y - snapshot.velocity.y)).toBeLessThanOrEqual(
        maximumVelocityDelta + 1e-9,
      );
      expect(next.position.y).toBeGreaterThanOrEqual(DEFAULT_FLIGHT_CONFIG.hoverClearance);
      snapshot = next;
    }
    expect(snapshot.position.y).toBeCloseTo(DEFAULT_FLIGHT_CONFIG.hoverClearance, 8);

    for (let tick = 0; tick < 300; tick += 1) {
      const next = stepFlight(snapshot, idleInput, flatEnvironment);
      expect(Math.abs(next.velocity.y - snapshot.velocity.y)).toBeLessThanOrEqual(
        maximumVelocityDelta + 1e-9,
      );
      expect(next.position.y).toBeGreaterThanOrEqual(DEFAULT_FLIGHT_CONFIG.hoverClearance);
      snapshot = next;
    }
    expect(snapshot.position.y).toBeCloseTo(DEFAULT_FLIGHT_CONFIG.normalClearance, 8);
  });

  it('climbs in anticipation and never advances a footprint into terrain it cannot clear', () => {
    const wallStart = 2;
    const terrain: FlightEnvironment = {
      bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
      surfaceHeight: (x) => (x >= wallStart ? 50 : 0),
    };
    let snapshot = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: DEFAULT_FLIGHT_CONFIG.normalClearance, z: 0 } },
      terrain,
    );
    let observedBlockedClimb = false;

    for (let tick = 0; tick < 420; tick += 1) {
      const next = stepFlight(snapshot, input({ move: { x: 1, z: 0 } }), terrain);
      const footprintSurface =
        terrain.surfaceHeight(next.position.x + DEFAULT_FLIGHT_CONFIG.footprintRadius, next.position.z) ?? 0;
      expect(next.position.y).toBeGreaterThanOrEqual(
        footprintSurface + DEFAULT_FLIGHT_CONFIG.normalClearance - 1e-9,
      );
      expect(Math.abs(next.velocity.y - snapshot.velocity.y)).toBeLessThanOrEqual(
        DEFAULT_FLIGHT_CONFIG.verticalAcceleration / 60 + 1e-9,
      );
      if (next.velocity.x === 0 && next.position.x < wallStart && next.velocity.y > 0) {
        observedBlockedClimb = true;
      }
      snapshot = next;
    }

    expect(observedBlockedClimb).toBe(true);
    expect(snapshot.position.x).toBeGreaterThan(wallStart);
  });

  it('keeps the aircraft footprint inside mission bounds and cancels outward velocity', () => {
    const bounded: FlightEnvironment = {
      bounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 },
      surfaceHeight: () => 0,
    };
    const spawn = createFlightSnapshot({ playerId: 'pilot-one', position: { x: 0, y: 10, z: 0 } }, bounded);
    const result = advance(spawn, input({ move: { x: 1, z: 1 } }), 300, bounded);
    const inset = DEFAULT_FLIGHT_CONFIG.boundaryMargin + DEFAULT_FLIGHT_CONFIG.footprintRadius;

    expect(result.position.x).toBeLessThanOrEqual(bounded.bounds.maxX - inset);
    expect(result.position.z).toBeLessThanOrEqual(bounded.bounds.maxZ - inset);
    expect(result.velocity.x).toBe(0);
    expect(result.velocity.z).toBe(0);
  });

  it('climbs past an immediate obstacle when terrain lookahead is zero', () => {
    const terrain: FlightEnvironment = {
      bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
      surfaceHeight: (x) => (x >= 2 ? 12 : 0),
    };
    const zeroLookahead = { ...DEFAULT_FLIGHT_CONFIG, terrainLookaheadSeconds: 0 };
    let snapshot = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: DEFAULT_FLIGHT_CONFIG.normalClearance, z: 0 } },
      terrain,
      zeroLookahead,
    );

    for (let tick = 0; tick < 300; tick += 1) {
      snapshot = stepFlight(snapshot, input({ move: { x: 1, z: 0 } }), terrain, zeroLookahead);
    }

    expect(snapshot.position.y).toBeGreaterThanOrEqual(12 + zeroLookahead.normalClearance);
    expect(snapshot.position.x).toBeGreaterThan(2);
  });

  it('rejects probe tuning that could skip voxel columns or create unbounded work', () => {
    expect(() =>
      createFlightSnapshot({ playerId: 'pilot-one', position: { x: 0, y: 10, z: 0 } }, flatEnvironment, {
        ...DEFAULT_FLIGHT_CONFIG,
        terrainProbeSpacing: Number.MIN_VALUE,
      }),
    ).toThrow(/invalid tuning values/);
    expect(() =>
      createFlightSnapshot({ playerId: 'pilot-one', position: { x: 0, y: 10, z: 0 } }, flatEnvironment, {
        ...DEFAULT_FLIGHT_CONFIG,
        terrainProbeSpacing: 1.01,
      }),
    ).toThrow(/invalid tuning values/);
    expect(() =>
      createFlightSnapshot({ playerId: 'pilot-one', position: { x: 0, y: 10, z: 0 } }, flatEnvironment, {
        ...DEFAULT_FLIGHT_CONFIG,
        verticalAcceleration: Number.MIN_VALUE,
      }),
    ).toThrow(/invalid tuning values/);
  });

  it('produces identical snapshots for identical command streams', () => {
    const commands = [
      input({ move: { x: 1, z: 0 }, aim: { x: 0, z: 1 } }),
      input({ move: { x: 1, z: -1 }, aim: { x: -1, z: 0 } }),
      input({ hover: true }),
    ];
    const run = () =>
      commands.reduce(
        (state, command) => stepFlight(state, command, flatEnvironment),
        createFlightSnapshot({ playerId: 'pilot-one', position: { x: 0, y: 10, z: 0 } }, flatEnvironment),
      );

    expect(run()).toEqual(run());
  });

  it('preserves finite bounded state, monotonic ticks, and prior snapshots', async () => {
    const component = fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true });
    const command = fc.record({
      move: fc.record({ x: component, z: component }),
      aim: fc.record({ x: component, z: component }),
      hover: fc.boolean(),
      firePrimary: fc.boolean(),
      fireSecondary: fc.boolean(),
      interact: fc.boolean(),
    });

    await fc.assert(
      fc.property(fc.array(command, { minLength: 1, maxLength: 180 }), (commands) => {
        let current = createFlightSnapshot(
          { playerId: 'pilot-one', position: { x: 0, y: 10, z: 0 } },
          flatEnvironment,
        );
        for (const nextInput of commands) {
          const before = {
            ...current,
            position: { ...current.position },
            velocity: { ...current.velocity },
          };
          const next = stepFlight(current, nextInput, flatEnvironment);
          expect(current).toStrictEqual(before);
          expect(next.tick).toBe(current.tick + 1);
          expect(Object.values(next.position).every(Number.isFinite)).toBe(true);
          expect(Object.values(next.velocity).every(Number.isFinite)).toBe(true);
          expect(Math.hypot(next.velocity.x, next.velocity.z)).toBeLessThanOrEqual(
            DEFAULT_FLIGHT_CONFIG.maxHorizontalSpeed + 1e-9,
          );
          expect(next.yawRadians).toBeGreaterThanOrEqual(-Math.PI);
          expect(next.yawRadians).toBeLessThan(Math.PI);
          expect(next.aimRadians).toBeGreaterThanOrEqual(-Math.PI);
          expect(next.aimRadians).toBeLessThan(Math.PI);
          expect(Object.is(next.position.x, -0)).toBe(false);
          expect(Object.is(next.position.y, -0)).toBe(false);
          expect(Object.is(next.position.z, -0)).toBe(false);
          expect(Object.is(next.velocity.x, -0)).toBe(false);
          expect(Object.is(next.velocity.y, -0)).toBe(false);
          expect(Object.is(next.velocity.z, -0)).toBe(false);
          current = next;
        }
      }),
      { numRuns: 100 },
    );
  });
});
