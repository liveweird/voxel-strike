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
