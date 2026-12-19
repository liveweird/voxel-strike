export { DEFAULT_COMBAT_CONFIG } from './config.js';
export { intersectSegmentSphere } from './intersections.js';
export { createCombatSession } from './session.js';
export { findWeaponImpact, type WeaponImpact } from './weapons.js';
export type {
  CannonConfig,
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  CombatFrame,
  CombatSession,
  DestructionCommit,
  Explosion,
  ResourceCapacities,
  RocketConfig,
  SupplyDefinition,
  ThreatConfig,
  ThreatDefinition,
} from './types.js';
