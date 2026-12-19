export { COLLISION_DAMAGE_CONFIG, DEFAULT_COMBAT_CONFIG } from './config.js';
export { addScaled, intersectSegmentSphere } from './intersections.js';
export { createCombatSession } from './session.js';
export { findWeaponImpact, resolveAimDirection, weaponMuzzlePosition, type WeaponImpact } from './weapons.js';
export type {
  CannonConfig,
  CollisionDamageConfig,
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  CombatFrame,
  CombatSession,
  DestructionCommit,
  Explosion,
  GroundPatrolDefinition,
  ResourceCapacities,
  RocketConfig,
  SupplyDefinition,
  ThreatConfig,
  ThreatDefinition,
} from './types.js';
