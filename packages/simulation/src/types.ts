import type { WorldVector3 } from '@voxel-strike/contracts';

/** Geometric world-space edges available to the flight simulation. */
export interface FlightBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * Minimal authoritative world query needed by flight rules.
 * `surfaceHeight` returns the top solid Y coordinate at an in-bounds X/Z point,
 * or `undefined` when that column is empty.
 */
export interface FlightEnvironment {
  readonly bounds: FlightBounds;
  /** World-space width of terrain columns used by conservative rotor clearance. */
  readonly terrainCellSize?: 1 | 0.5 | 0.25;
  readonly surfaceHeight: (x: number, z: number) => number | undefined;
}

/** Centralized tuning values. Units are world units, seconds, and radians. */
export interface FlightConfig {
  readonly maxHorizontalSpeed: number;
  readonly horizontalAcceleration: number;
  readonly horizontalBraking: number;
  readonly hoverMaxHorizontalSpeed: number;
  readonly hoverHorizontalAcceleration: number;
  readonly yawRateRadiansPerSecond: number;
  readonly normalClearance: number;
  readonly hoverClearance: number;
  readonly footprintRadius: number;
  readonly boundaryMargin: number;
  readonly terrainLookaheadSeconds: number;
  readonly terrainProbeSpacing: number;
  readonly maxClimbSpeed: number;
  readonly maxDescentSpeed: number;
  readonly verticalAcceleration: number;
}

export interface FlightSpawn {
  readonly playerId: string;
  readonly position: WorldVector3;
  readonly yawRadians?: number;
  readonly aimRadians?: number;
  readonly tick?: number;
}
