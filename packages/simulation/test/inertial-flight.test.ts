import { describe, expect, it } from 'vitest';

import type { FlightInput, FlightSnapshot } from '@voxel-strike/contracts';
import {
  DEFAULT_FLIGHT_CONFIG,
  INERTIAL_FLIGHT_CONFIG,
  createFlightSnapshot,
  getFlightClearance,
  stepFlight,
  type FlightConfig,
  type FlightEnvironment,
} from '../src/index.js';

const flatEnvironment: FlightEnvironment = {
  bounds: { minX: -500, maxX: 500, minZ: -500, maxZ: 500 },
  surfaceHeight: () => 0,
};

const idleInput: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

function input(overrides: Partial<FlightInput>): FlightInput {
  return { ...idleInput, ...overrides };
}

function movingSnapshot(speedX = 12, speedZ = 0): FlightSnapshot {
  return {
    ...createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: 9, z: 0 } },
      flatEnvironment,
      INERTIAL_FLIGHT_CONFIG,
    ),
    velocity: { x: speedX, y: 0, z: speedZ },
  };
}

function advance(
  initial: FlightSnapshot,
  command: FlightInput,
  ticks: number,
  config: Readonly<FlightConfig>,
  environment = flatEnvironment,
): FlightSnapshot {
  let current = initial;
  for (let tick = 0; tick < ticks; tick += 1) {
    current = stepFlight(current, command, environment, config);
  }
  return current;
}

function brakeToStop(
  initial: FlightSnapshot,
  config: Readonly<FlightConfig>,
): { snapshot: FlightSnapshot; ticks: number } {
  let snapshot = initial;
  let ticks = 0;
  while (Math.hypot(snapshot.velocity.x, snapshot.velocity.z) > 0 && ticks < 600) {
    snapshot = stepFlight(snapshot, idleInput, flatEnvironment, config);
    ticks += 1;
  }
  return { snapshot, ticks };
}

describe('inertial flight tuning', () => {
  it('publishes the immutable v0.19 tuning without changing the existing default', () => {
    expect(INERTIAL_FLIGHT_CONFIG).toEqual({
      maxHorizontalSpeed: 24,
      horizontalAcceleration: 14,
      horizontalBraking: 6,
      hoverMaxHorizontalSpeed: 4,
      hoverHorizontalAcceleration: 30,
      yawRateRadiansPerSecond: Math.PI,
      normalClearance: 9,
      hoverClearance: 3.25,
      footprintRadius: 3.75,
      boundaryMargin: 1,
      terrainLookaheadSeconds: 0.75,
      terrainProbeSpacing: 0.5,
      maxClimbSpeed: 10,
      maxDescentSpeed: 6,
      verticalAcceleration: 18,
    });
    expect(Object.isFrozen(INERTIAL_FLIGHT_CONFIG)).toBe(true);
    expect(DEFAULT_FLIGHT_CONFIG.horizontalAcceleration).toBe(18);
    expect(DEFAULT_FLIGHT_CONFIG.horizontalBraking).toBe(12);
  });

  it('doubles coast time and distance from the same cruise speed', () => {
    const previous = brakeToStop(movingSnapshot(), {
      ...INERTIAL_FLIGHT_CONFIG,
      horizontalBraking: DEFAULT_FLIGHT_CONFIG.horizontalBraking,
    });
    const inertial = brakeToStop(movingSnapshot(), INERTIAL_FLIGHT_CONFIG);

    expect(previous.ticks).toBe(61);
    expect(previous.snapshot.position.x).toBeCloseTo(5.9, 8);
    expect(inertial.ticks).toBe(121);
    expect(inertial.snapshot.position.x).toBeCloseTo(11.9, 8);
  });

  it.each([30, 60])('gains coast distance even after an equal %s-tick movement pulse', (ticks) => {
    const previousConfig = {
      ...INERTIAL_FLIGHT_CONFIG,
      horizontalAcceleration: DEFAULT_FLIGHT_CONFIG.horizontalAcceleration,
      horizontalBraking: DEFAULT_FLIGHT_CONFIG.horizontalBraking,
    };
    const command = input({ move: { x: 1, z: 0 } });
    const previous = advance(movingSnapshot(0), command, ticks, previousConfig);
    const inertial = advance(movingSnapshot(0), command, ticks, INERTIAL_FLIGHT_CONFIG);
    const previousStop = brakeToStop(previous, previousConfig);
    const inertialStop = brakeToStop(inertial, INERTIAL_FLIGHT_CONFIG);

    expect(inertial.velocity.x).toBeLessThan(previous.velocity.x);
    expect(inertialStop.snapshot.position.x - inertial.position.x).toBeGreaterThan(
      previousStop.snapshot.position.x - previous.position.x,
    );
    expect(inertialStop.ticks).toBeGreaterThan(previousStop.ticks);
  });

  it('carries more lateral velocity through a one-second 90-degree turn and reversal', () => {
    const previousConfig = {
      ...INERTIAL_FLIGHT_CONFIG,
      horizontalAcceleration: DEFAULT_FLIGHT_CONFIG.horizontalAcceleration,
    };
    const turn = input({ move: { x: 0, z: 1 } });
    const reverse = input({ move: { x: -1, z: 0 } });
    const previousTurn = advance(movingSnapshot(), turn, 60, previousConfig);
    const inertialTurn = advance(movingSnapshot(), turn, 60, INERTIAL_FLIGHT_CONFIG);
    const previousReverse = advance(movingSnapshot(), reverse, 60, previousConfig);
    const inertialReverse = advance(movingSnapshot(), reverse, 60, INERTIAL_FLIGHT_CONFIG);

    expect(inertialTurn.velocity.x).toBeGreaterThan(previousTurn.velocity.x);
    expect(inertialTurn.position.x).toBeGreaterThan(previousTurn.position.x);
    expect(inertialTurn.velocity.z).toBeLessThan(previousTurn.velocity.z);
    expect(previousReverse.velocity.x).toBeCloseTo(-6, 8);
    expect(inertialReverse.velocity.x).toBeCloseTo(-2, 8);
  });

  it('normalizes diagonal input, preserves independent aim and bounds the slower yaw response', () => {
    const spawn = createFlightSnapshot(
      { playerId: 'pilot-one', position: { x: 0, y: 9, z: 0 } },
      flatEnvironment,
      INERTIAL_FLIGHT_CONFIG,
    );
    const cardinal = advance(spawn, input({ move: { x: 1, z: 0 } }), 60, INERTIAL_FLIGHT_CONFIG);
    const diagonal = advance(
      spawn,
      input({ move: { x: 1, z: 1 }, aim: { x: -1, z: 0 } }),
      60,
      INERTIAL_FLIGHT_CONFIG,
    );

    expect(Math.hypot(diagonal.velocity.x, diagonal.velocity.z)).toBeCloseTo(cardinal.velocity.x, 8);
    expect(diagonal.aimRadians).toBeCloseTo(-Math.PI / 2, 8);
    expect(diagonal.yawRadians).toBeCloseTo(-Math.PI / 2, 8);
    expect(diagonal.velocity.x).toBeGreaterThan(0);
    expect(diagonal.velocity.z).toBeGreaterThan(0);
  });

  it('uses deliberate hover to capture cruise momentum within a safe interaction window', () => {
    const hovering = advance(movingSnapshot(), input({ hover: true }), 24, INERTIAL_FLIGHT_CONFIG);

    expect(Math.hypot(hovering.velocity.x, hovering.velocity.z)).toBe(0);
    expect(hovering.position.x).toBeCloseTo(2.3, 8);
    expect(hovering.hoverActive).toBe(true);
  });

  it.each([0.5, 0.25] as const)(
    'preserves rotor clearance and bounded motion over a %s-unit ridge',
    (terrainCellSize) => {
      const ridgeStart = 16;
      const environment: FlightEnvironment = {
        bounds: { minX: 0, maxX: 48, minZ: 0, maxZ: 48 },
        terrainCellSize,
        surfaceHeight: (x) => (x >= ridgeStart ? 10 : 0),
      };
      let snapshot = createFlightSnapshot(
        { playerId: 'pilot-one', position: { x: 8, y: 0, z: 24 } },
        environment,
        INERTIAL_FLIGHT_CONFIG,
      );

      for (let tick = 0; tick < 360; tick += 1) {
        snapshot = stepFlight(snapshot, input({ move: { x: 1, z: 0 } }), environment, INERTIAL_FLIGHT_CONFIG);
        expect(getFlightClearance(snapshot, environment, INERTIAL_FLIGHT_CONFIG)).toBeGreaterThanOrEqual(
          INERTIAL_FLIGHT_CONFIG.normalClearance - 1e-9,
        );
      }

      const inset = INERTIAL_FLIGHT_CONFIG.footprintRadius + INERTIAL_FLIGHT_CONFIG.boundaryMargin;
      expect(snapshot.position.x).toBeLessThanOrEqual(environment.bounds.maxX - inset);
      expect(snapshot.velocity.x).toBe(0);
    },
  );
});
