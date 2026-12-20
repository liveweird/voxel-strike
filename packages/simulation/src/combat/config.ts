import { DEFAULT_FLIGHT_CONFIG } from '../config.js';
import type { AerialThreatConfig, CollisionDamageConfig, CombatConfig } from './types.js';

export const COLLISION_DAMAGE_CONFIG: Readonly<CollisionDamageConfig> = Object.freeze({
  minimumSpeed: 4,
  damagePerSpeed: 2,
  maxDamage: 40,
  graceTicks: 30,
});

const AERIAL_COLLISION_HALF_EXTENTS = Object.freeze({ x: 1.8, y: 0.9, z: 1.8 });

/** Ready-to-use authoritative tuning for simple enemy helicopter patrols. */
export const AERIAL_THREAT_CONFIG: Readonly<AerialThreatConfig> = Object.freeze({
  flight: Object.freeze({
    maxHorizontalSpeed: 9,
    horizontalAcceleration: 7,
    horizontalBraking: 8,
    hoverMaxHorizontalSpeed: 3,
    hoverHorizontalAcceleration: 12,
    yawRateRadiansPerSecond: Math.PI * 0.8,
    normalClearance: 7,
    hoverClearance: 3,
    footprintRadius: 2,
    boundaryMargin: 0.75,
    terrainLookaheadSeconds: 0.8,
    terrainProbeSpacing: 0.5,
    maxClimbSpeed: 7,
    maxDescentSpeed: 4,
    verticalAcceleration: 12,
    collision: Object.freeze({
      halfExtents: AERIAL_COLLISION_HALF_EXTENTS,
      restitution: 0.3,
      minimumBounceSpeed: 0.75,
    }),
  }),
  collisionDamage: Object.freeze({
    minimumSpeed: 3,
    damagePerSpeed: 2,
    maxDamage: 30,
    graceTicks: 30,
  }),
  standoffDistance: 18,
  standoffTolerance: 4,
  leashDistance: 40,
  engagementTicks: 240,
  lineOfSightLossTicks: 60,
  waypointArrivalDistance: 1.5,
  returnArrivalDistance: 2.5,
});

export const DEFAULT_COMBAT_CONFIG: Readonly<CombatConfig> = Object.freeze({
  flight: DEFAULT_FLIGHT_CONFIG,
  cannon: Object.freeze({
    range: 70,
    damage: 18,
    cooldownTicks: 6,
    terrainBlastRadius: 1.4,
    terrainBlastStrength: 0.3,
  }),
  rocket: Object.freeze({
    speedPerTick: 1.2,
    lifetimeTicks: 90,
    cooldownTicks: 30,
    activeLimit: 4,
    blastRadius: 5,
    blastStrength: 0.9,
    maximumDamage: 70,
  }),
  threat: Object.freeze({
    detectionRange: 52,
    windupTicks: 45,
    cooldownTicks: 90,
    projectileSpeedPerTick: 0.65,
    projectileLifetimeTicks: 150,
    projectileDamage: 12,
    playerCollisionRadius: 1.8,
    supportTolerance: 0.25,
    activeProjectileLimit: 12,
  }),
  defaultAimDistance: 28,
  muzzleOffsetY: -1,
  supplyMaximumSpeed: 1.6,
  supplyMaximumClearance: 4.5,
});
