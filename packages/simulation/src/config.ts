import type { FlightConfig } from './types.js';

export const DEFAULT_FLIGHT_CONFIG: Readonly<FlightConfig> = Object.freeze({
  maxHorizontalSpeed: 24,
  horizontalAcceleration: 18,
  horizontalBraking: 12,
  hoverMaxHorizontalSpeed: 4,
  hoverHorizontalAcceleration: 30,
  yawRateRadiansPerSecond: Math.PI * 1.5,
  normalClearance: 8,
  hoverClearance: 2.5,
  footprintRadius: 1.25,
  boundaryMargin: 0.5,
  terrainLookaheadSeconds: 0.75,
  terrainProbeSpacing: 0.5,
  maxClimbSpeed: 10,
  maxDescentSpeed: 6,
  verticalAcceleration: 18,
});

/** More deliberate cruise handling for new v0.19 gameplay rules. */
export const INERTIAL_FLIGHT_CONFIG: Readonly<FlightConfig> = Object.freeze({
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

const COLLISION_HALF_EXTENTS = Object.freeze({ x: 2.6, y: 1.5, z: 2.6 });

/** Physical voxel contact response for new gameplay rules; historical tuning stays unchanged. */
export const COLLISION_FLIGHT_CONFIG: Readonly<FlightConfig> = Object.freeze({
  ...INERTIAL_FLIGHT_CONFIG,
  collision: Object.freeze({
    halfExtents: COLLISION_HALF_EXTENTS,
    restitution: 0.35,
    minimumBounceSpeed: 1,
  }),
});

/** Numerically stable physical contact response for new gameplay rules. */
export const STABILIZED_COLLISION_FLIGHT_CONFIG: Readonly<FlightConfig> = Object.freeze({
  ...COLLISION_FLIGHT_CONFIG,
  collision: Object.freeze({
    ...COLLISION_FLIGHT_CONFIG.collision!,
    contactPolicy: 'stable',
  }),
});
