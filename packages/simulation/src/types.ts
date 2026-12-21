import type { FlightSnapshot, WorldVector3 } from '@voxel-strike/contracts';
import type { VoxelSweepContactPolicy, VoxelSweepHit } from '@voxel-strike/voxels';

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
  /** Fixed water level at this point, including beneath a bridge. Water is never solid support. */
  readonly waterLevel?: (x: number, z: number) => number | undefined;
  /** Authoritative solid-voxel query required by collision-enabled flight tuning. */
  readonly sweepTerrain?: (
    start: Readonly<WorldVector3>,
    end: Readonly<WorldVector3>,
    halfExtents: Readonly<WorldVector3>,
    contactPolicy?: VoxelSweepContactPolicy,
  ) => Readonly<VoxelSweepHit> | undefined;
}

/** Physical aircraft box and normal-velocity response at voxel contact. */
export interface FlightCollisionConfig {
  readonly halfExtents: Readonly<WorldVector3>;
  readonly restitution: number;
  readonly minimumBounceSpeed: number;
  /** Numerical face-contact behavior; omitted configurations retain published results. */
  readonly contactPolicy?: VoxelSweepContactPolicy;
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
  readonly collision?: Readonly<FlightCollisionConfig>;
}

export interface FlightImpact {
  /** Largest inward speed along a solid contact normal during this tick. */
  readonly speed: number;
  /** Outward normal of the contacted solid voxel face. */
  readonly normal: Readonly<WorldVector3>;
}

export interface FlightStepResult {
  readonly snapshot: FlightSnapshot;
  readonly impact?: FlightImpact;
}

export interface FlightSpawn {
  readonly playerId: string;
  readonly position: WorldVector3;
  readonly yawRadians?: number;
  readonly aimRadians?: number;
  readonly tick?: number;
}
