import { describe, expect, it } from 'vitest';

import {
  CONTRACT_FORMAT_VERSION,
  type FlightInput,
  type FlightSnapshot,
  type MaterialDefinition,
} from '@voxel-strike/contracts';
import { surfaceHeight, sweepVoxelBox, VoxelWorld, type VoxelSize } from '@voxel-strike/voxels';

import {
  COLLISION_FLIGHT_CONFIG,
  INERTIAL_FLIGHT_CONFIG,
  STABILIZED_COLLISION_FLIGHT_CONFIG,
  getFlightClearance,
  stepFlight,
  stepFlightWithImpact,
  type FlightEnvironment,
} from '../src/index.js';

const MATERIALS: readonly MaterialDefinition[] = [
  {
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: 1,
    key: 'stone',
    solid: true,
    blastResistance: 0.8,
    color: { r: 0.45, g: 0.4, b: 0.3, a: 1 },
  },
];

const CRUISE_INPUT: FlightInput = {
  move: { x: 1, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

describe('water clearance', () => {
  it('hovers above water without turning the water into a collision surface', () => {
    const environment: FlightEnvironment = {
      ...emptyEnvironment(),
      surfaceHeight: () => 1,
      waterLevel: () => 4,
    };
    const config = STABILIZED_COLLISION_FLIGHT_CONFIG;
    let flight = snapshot({ x: 20, y: 4 + config.normalClearance, z: 20 });
    const hover = { ...CRUISE_INPUT, move: { x: 0, z: 0 }, hover: true };
    for (let tick = 0; tick < 240; tick += 1) {
      const result = stepFlightWithImpact(flight, hover, environment, config);
      expect(result.impact).toBeUndefined();
      flight = result.snapshot;
    }
    expect(flight.position.y).toBeCloseTo(4 + config.hoverClearance, 5);
    expect(getFlightClearance(flight, environment, config)).toBeCloseTo(config.hoverClearance, 5);
    expect(getFlightClearance(snapshot({ x: 20, y: 4.1, z: 20 }), environment, config)).toBeCloseTo(0.1);
  });
});

function snapshot(
  position: FlightSnapshot['position'],
  velocity: FlightSnapshot['velocity'] = { x: 0, y: 0, z: 0 },
): FlightSnapshot {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    tick: 0,
    playerId: 'pilot-one',
    position,
    velocity,
    yawRadians: 0,
    aimRadians: 0,
    hoverActive: false,
  };
}

function emptyEnvironment(): FlightEnvironment {
  return {
    bounds: { minX: 0, maxX: 40, minZ: 0, maxZ: 40 },
    surfaceHeight: () => 0,
    sweepTerrain: () => undefined,
  };
}

function worldEnvironment(world: VoxelWorld): FlightEnvironment {
  return {
    bounds: { minX: 0, maxX: 40, minZ: 0, maxZ: 40 },
    terrainCellSize: world.voxelSize,
    surfaceHeight: (x, z) => surfaceHeight(world, x, z),
    sweepTerrain: (start, end, halfExtents, contactPolicy) =>
      sweepVoxelBox(world, start, end, halfExtents, contactPolicy),
  };
}

function makeWorld(voxelSize: VoxelSize): VoxelWorld {
  return new VoxelWorld({
    dimensions: { x: 40 / voxelSize, y: 32 / voxelSize, z: 40 / voxelSize },
    voxelSize,
    materials: MATERIALS,
  });
}

function addWall(world: VoxelWorld): void {
  const size = world.voxelSize;
  const edits = [];
  for (let y = 0; y < 32 / size; y += 1) {
    for (let z = 10 / size; z < 30 / size; z += 1) {
      edits.push({ coordinate: { x: 16 / size, y, z }, materialId: 1 });
    }
  }
  world.applyEdits(edits);
}

function addPerpendicularWalls(world: VoxelWorld): void {
  const size = world.voxelSize;
  const edits = [];
  for (let y = 0; y < 32 / size; y += 1) {
    for (let horizontal = 0; horizontal < 32 / size; horizontal += 1) {
      edits.push({ coordinate: { x: 8 / size, y, z: horizontal }, materialId: 1 });
      edits.push({ coordinate: { x: horizontal, y, z: 8 / size }, materialId: 1 });
    }
  }
  world.applyEdits(edits);
}

describe('physical flight contacts', () => {
  it('publishes deeply frozen opt-in collision tuning without changing v0.19 tuning', () => {
    expect(COLLISION_FLIGHT_CONFIG).toEqual({
      ...INERTIAL_FLIGHT_CONFIG,
      collision: {
        halfExtents: { x: 2.6, y: 1.5, z: 2.6 },
        restitution: 0.35,
        minimumBounceSpeed: 1,
      },
    });
    expect(Object.isFrozen(COLLISION_FLIGHT_CONFIG)).toBe(true);
    expect(Object.isFrozen(COLLISION_FLIGHT_CONFIG.collision)).toBe(true);
    expect(Object.isFrozen(COLLISION_FLIGHT_CONFIG.collision?.halfExtents)).toBe(true);
    expect(INERTIAL_FLIGHT_CONFIG.collision).toBeUndefined();
    expect(COLLISION_FLIGHT_CONFIG.collision?.contactPolicy).toBeUndefined();
    expect(STABILIZED_COLLISION_FLIGHT_CONFIG).toEqual({
      ...COLLISION_FLIGHT_CONFIG,
      collision: { ...COLLISION_FLIGHT_CONFIG.collision, contactPolicy: 'stable' },
    });
    expect(Object.isFrozen(STABILIZED_COLLISION_FLIGHT_CONFIG)).toBe(true);
    expect(Object.isFrozen(STABILIZED_COLLISION_FLIGHT_CONFIG.collision)).toBe(true);
  });

  it.each([0.5, 0.25] as const)(
    'rebounds from a simultaneous %s-unit wall corner without entering a permanent overlap',
    (voxelSize) => {
      const world = new VoxelWorld({
        dimensions: { x: 80 / voxelSize, y: 32 / voxelSize, z: 80 / voxelSize },
        voxelSize,
        materials: MATERIALS,
      });
      addPerpendicularWalls(world);
      const environment: FlightEnvironment = {
        bounds: { minX: 0, maxX: 80, minZ: 0, maxZ: 80 },
        terrainCellSize: voxelSize,
        surfaceHeight: (x, z) =>
          (x >= 8 && x < 8 + voxelSize) || (z >= 8 && z < 8 + voxelSize) ? 32 : undefined,
        sweepTerrain: (start, end, halfExtents, contactPolicy) =>
          sweepVoxelBox(world, start, end, halfExtents, contactPolicy),
      };
      const initial = snapshot({ x: 5.300000000000001, y: 9, z: 5.3 }, { x: 12, y: 0, z: 12 });
      const diagonalInput = { ...CRUISE_INPUT, move: { x: 1, z: 1 } };
      let legacy = initial;
      for (let tick = 0; tick < 3; tick += 1) {
        legacy = stepFlightWithImpact(legacy, diagonalInput, environment, COLLISION_FLIGHT_CONFIG).snapshot;
      }
      expect(legacy.position.x).toBeGreaterThan(5.4);
      expect(legacy.velocity).toEqual({ x: 0, y: 0, z: 0 });

      let current = initial;
      const first = stepFlightWithImpact(
        current,
        diagonalInput,
        environment,
        STABILIZED_COLLISION_FLIGHT_CONFIG,
      );
      current = first.snapshot;

      expect(first.impact?.speed).toBeGreaterThan(12);
      expect(current.position.x).toBeLessThanOrEqual(5.4);
      expect(current.position.z).toBeLessThanOrEqual(5.4);
      expect(current.velocity.x).toBeLessThan(0);
      expect(current.velocity.z).toBeLessThan(0);

      for (let tick = 0; tick < 5; tick += 1) {
        current = stepFlightWithImpact(
          current,
          { ...CRUISE_INPUT, move: { x: -1, z: -1 } },
          environment,
          STABILIZED_COLLISION_FLIGHT_CONFIG,
        ).snapshot;
      }
      expect(current.position.x).toBeLessThan(5.3);
      expect(current.position.z).toBeLessThan(5.3);
      expect(Math.hypot(current.velocity.x, current.velocity.z)).toBeGreaterThan(1);
    },
  );

  it('keeps a genuine restored overlap stationary across subsequent ticks', () => {
    const world = makeWorld(0.5);
    addWall(world);
    const environment = worldEnvironment(world);
    const initial = snapshot({ x: 13.5, y: 9, z: 20 }, { x: -3, y: 0, z: 0 });
    const moveAway = { ...CRUISE_INPUT, move: { x: -1, z: 0 } };
    const first = stepFlightWithImpact(initial, moveAway, environment, STABILIZED_COLLISION_FLIGHT_CONFIG);
    const second = stepFlightWithImpact(
      first.snapshot,
      moveAway,
      environment,
      STABILIZED_COLLISION_FLIGHT_CONFIG,
    );

    expect(first.impact).toBeUndefined();
    expect(first.snapshot.position).toEqual(initial.position);
    expect(first.snapshot.velocity).toEqual({ x: 0, y: 0, z: 0 });
    expect(second.impact).toBeUndefined();
    expect(second.snapshot.position).toEqual(initial.position);
    expect(second.snapshot.velocity).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('requires an authoritative solid sweep only for collision-enabled flight', () => {
    const environment = { ...emptyEnvironment(), sweepTerrain: undefined };
    expect(() =>
      stepFlightWithImpact(
        snapshot({ x: 10, y: 9, z: 20 }),
        CRUISE_INPUT,
        environment,
        COLLISION_FLIGHT_CONFIG,
      ),
    ).toThrow(/sweepTerrain.*collision/i);
    expect(() =>
      stepFlight(snapshot({ x: 10, y: 9, z: 20 }), CRUISE_INPUT, environment, INERTIAL_FLIGHT_CONFIG),
    ).not.toThrow();
  });

  it('moves immediately from low hover and treats desired clearance as guidance, not a wall', () => {
    const environment: FlightEnvironment = {
      ...emptyEnvironment(),
      surfaceHeight: (x) => (x >= 13 ? 20 : 0),
    };
    const previous = snapshot({ x: 10, y: COLLISION_FLIGHT_CONFIG.hoverClearance, z: 20 });

    const result = stepFlightWithImpact(previous, CRUISE_INPUT, environment, COLLISION_FLIGHT_CONFIG);

    expect(result.snapshot.position.x).toBeGreaterThan(previous.position.x);
    expect(result.snapshot.velocity.x).toBeGreaterThan(0);
    expect(result.impact).toBeUndefined();
  });

  it.each([0.5, 0.25] as const)(
    'deflects from an occupied %s-unit wall without penetration or tunneling',
    (voxelSize) => {
      const world = makeWorld(voxelSize);
      addWall(world);
      const environment = worldEnvironment(world);
      let current = snapshot({ x: 12.5, y: 9, z: 20 }, { x: 24, y: 0, z: 0 });
      let collision;

      for (let tick = 0; tick < 10 && collision === undefined; tick += 1) {
        const result = stepFlightWithImpact(current, CRUISE_INPUT, environment, COLLISION_FLIGHT_CONFIG);
        current = result.snapshot;
        collision = result.impact;
      }

      expect(collision).toMatchObject({ speed: 24, normal: { x: -1, y: 0, z: 0 } });
      expect(current.position.x + COLLISION_FLIGHT_CONFIG.collision!.halfExtents.x).toBeLessThanOrEqual(16);
      expect(current.velocity.x).toBeCloseTo(-24 * COLLISION_FLIGHT_CONFIG.collision!.restitution, 10);
    },
  );

  it('deflects downward from a real roof instead of snapping through it', () => {
    const world = makeWorld(0.5);
    const edits = [];
    for (let x = 10 / world.voxelSize; x < 30 / world.voxelSize; x += 1) {
      for (let z = 10 / world.voxelSize; z < 30 / world.voxelSize; z += 1) {
        edits.push({ coordinate: { x, y: 24, z }, materialId: 1 });
      }
    }
    world.applyEdits(edits);
    const environment = worldEnvironment(world);
    let current = snapshot({ x: 20, y: 10, z: 20 }, { x: 0, y: 10, z: 0 });
    let collision;

    for (let tick = 0; tick < 10 && collision === undefined; tick += 1) {
      const result = stepFlightWithImpact(
        current,
        { ...CRUISE_INPUT, move: { x: 0, z: 0 } },
        environment,
        COLLISION_FLIGHT_CONFIG,
      );
      current = result.snapshot;
      collision = result.impact;
    }

    expect(collision?.normal).toEqual({ x: 0, y: -1, z: 0 });
    expect(collision?.speed).toBeGreaterThan(1);
    expect(current.position.y + COLLISION_FLIGHT_CONFIG.collision!.halfExtents.y).toBeLessThanOrEqual(12);
    expect(current.velocity.y).toBeLessThan(0);
  });

  it('projects a slow inward scrape while retaining tangential speed', () => {
    const world = makeWorld(0.5);
    addWall(world);
    const environment = worldEnvironment(world);
    const previous = snapshot({ x: 13.4, y: 9, z: 18 }, { x: 0.5, y: 0, z: 12 });
    const result = stepFlightWithImpact(
      previous,
      { ...CRUISE_INPUT, move: { x: 0, z: 1 } },
      environment,
      COLLISION_FLIGHT_CONFIG,
    );

    expect(result.impact?.speed).toBeGreaterThan(0);
    expect(result.impact?.speed).toBeLessThan(1);
    expect(result.snapshot.velocity.x).toBe(0);
    expect(result.snapshot.velocity.z).toBeGreaterThan(11);
    expect(result.snapshot.position.z).toBeGreaterThan(previous.position.z);
  });

  it('uses current voxel occupancy so a sufficiently large edited opening is traversable', () => {
    const world = makeWorld(0.5);
    addWall(world);
    const size = world.voxelSize;
    const opening = [];
    for (let y = 0; y < 16 / size; y += 1) {
      for (let z = 17 / size; z < 23 / size; z += 1) {
        opening.push({ coordinate: { x: 16 / size, y, z }, materialId: 0 });
      }
    }
    world.applyEdits(opening);
    const environment = { ...worldEnvironment(world), surfaceHeight: () => 0 };
    let current = snapshot({ x: 12.5, y: 10, z: 20 }, { x: 24, y: 0, z: 0 });
    let impactObserved = false;

    for (let tick = 0; tick < 20; tick += 1) {
      const result = stepFlightWithImpact(current, CRUISE_INPUT, environment, COLLISION_FLIGHT_CONFIG);
      current = result.snapshot;
      impactObserved ||= result.impact !== undefined;
    }

    expect(impactObserved).toBe(false);
    expect(current.position.x - COLLISION_FLIGHT_CONFIG.collision!.halfExtents.x).toBeGreaterThan(16.5);
  });

  it('keeps the physical floor and configured map inset non-damaging', () => {
    const environment = emptyEnvironment();
    const floor = stepFlightWithImpact(
      snapshot({ x: 20, y: 1.5, z: 20 }, { x: 0, y: -10, z: 0 }),
      { ...CRUISE_INPUT, move: { x: 0, z: 0 } },
      environment,
      COLLISION_FLIGHT_CONFIG,
    );
    const edge = stepFlightWithImpact(
      snapshot({ x: 4.75, y: 9, z: 20 }, { x: -24, y: 0, z: 0 }),
      { ...CRUISE_INPUT, move: { x: -1, z: 0 } },
      environment,
      COLLISION_FLIGHT_CONFIG,
    );

    expect(floor.snapshot.position.y).toBe(1.5);
    expect(floor.impact).toBeUndefined();
    expect(edge.snapshot.position.x).toBe(4.75);
    expect(edge.snapshot.velocity.x).toBe(0);
    expect(edge.impact).toBeUndefined();
  });

  it('uses true tick time when a solid wall is reached before the map boundary', () => {
    const world = makeWorld(0.25);
    const edits = [];
    for (let y = 0; y < 32 / world.voxelSize; y += 1) {
      for (let z = 10 / world.voxelSize; z < 30 / world.voxelSize; z += 1) {
        edits.push({ coordinate: { x: 17.75 / world.voxelSize, y, z }, materialId: 1 });
      }
    }
    world.applyEdits(edits);
    const environment: FlightEnvironment = {
      ...worldEnvironment(world),
      bounds: { minX: 0, maxX: 20, minZ: 0, maxZ: 40 },
    };

    const result = stepFlightWithImpact(
      snapshot({ x: 15, y: 9, z: 20 }, { x: 24, y: 0, z: 0 }),
      CRUISE_INPUT,
      environment,
      COLLISION_FLIGHT_CONFIG,
    );

    expect(result.impact).toMatchObject({ speed: 24, normal: { x: -1, y: 0, z: 0 } });
    expect(result.snapshot.position.x).toBeCloseTo(15.0625, 10);
    expect(result.snapshot.velocity.x).toBeCloseTo(-8.4, 10);
  });

  it('reaches an edge on the original diagonal then uses the remaining tick to slide tangent', () => {
    const sweeps: Array<{ start: FlightSnapshot['position']; end: FlightSnapshot['position'] }> = [];
    const environment: FlightEnvironment = {
      bounds: { minX: 0, maxX: 20, minZ: 0, maxZ: 40 },
      surfaceHeight: () => 0,
      sweepTerrain(start, end) {
        sweeps.push({ start: { ...start }, end: { ...end } });
        return undefined;
      },
    };
    const previous = snapshot({ x: 15.2, y: 9, z: 10 }, { x: 12, y: 0, z: 12 });

    const result = stepFlightWithImpact(
      previous,
      { ...CRUISE_INPUT, move: { x: 1, z: 1 } },
      environment,
      COLLISION_FLIGHT_CONFIG,
    );

    expect(sweeps).toHaveLength(2);
    expect(sweeps[0]?.end.x).toBe(15.25);
    const firstX = sweeps[0]!.end.x - sweeps[0]!.start.x;
    const firstZ = sweeps[0]!.end.z - sweeps[0]!.start.z;
    expect(firstZ / firstX).toBeCloseTo(1, 10);
    expect(sweeps[1]?.start).toEqual(sweeps[0]?.end);
    expect(sweeps[1]?.end.x).toBe(15.25);
    expect(result.snapshot.position.z).toBeCloseTo(previous.position.z + result.snapshot.velocity.z / 60, 10);
    expect(result.snapshot.velocity.x).toBe(0);
    expect(result.impact).toBeUndefined();
  });

  it('preserves an exact historical inertial step when collision is not configured', () => {
    const historicalEnvironment: FlightEnvironment = {
      bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 },
      surfaceHeight: () => 0,
    };
    const previous = {
      ...snapshot({ x: 1, y: 9, z: 2 }, { x: 12, y: 0, z: -3 }),
      tick: 7,
      yawRadians: 0.5,
      aimRadians: -0.25,
    };

    expect(
      stepFlight(
        previous,
        { ...CRUISE_INPUT, move: { x: 0, z: 1 }, aim: { x: -1, z: 0 } },
        historicalEnvironment,
        INERTIAL_FLIGHT_CONFIG,
      ),
    ).toEqual({
      formatVersion: CONTRACT_FORMAT_VERSION,
      tick: 8,
      playerId: 'pilot-one',
      position: { x: 1.1984205726320143, y: 9, z: 1.9535537115779678 },
      velocity: { x: 11.905234357920863, y: 0, z: -2.78677730532194 },
      yawRadians: 0.4476401224401698,
      aimRadians: -Math.PI / 2,
      hoverActive: false,
    });
  });

  it('measures ground below the aircraft instead of treating an overhead roof as ground', () => {
    const world = makeWorld(0.5);
    const edits = [];
    for (let x = 0; x < 40 / world.voxelSize; x += 1) {
      for (let z = 0; z < 40 / world.voxelSize; z += 1) {
        edits.push({ coordinate: { x, y: 0, z }, materialId: 1 });
      }
    }
    for (let x = 8 / world.voxelSize; x < 12 / world.voxelSize; x += 1) {
      for (let z = 8 / world.voxelSize; z < 12 / world.voxelSize; z += 1) {
        edits.push({ coordinate: { x, y: 16, z }, materialId: 1 });
      }
    }
    world.applyEdits(edits);
    const environment = worldEnvironment(world);
    const current = snapshot({ x: 10, y: 5, z: 10 });

    expect(getFlightClearance(current, environment, INERTIAL_FLIGHT_CONFIG)).toBe(0);
    expect(getFlightClearance(current, environment, COLLISION_FLIGHT_CONFIG)).toBe(4.5);
  });
});
