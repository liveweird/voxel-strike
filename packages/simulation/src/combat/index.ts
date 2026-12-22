export { AERIAL_THREAT_CONFIG, COLLISION_DAMAGE_CONFIG, DEFAULT_COMBAT_CONFIG } from './config.js';
export { addScaled, intersectSegmentSphere } from './intersections.js';
export { createCombatSession } from './session.js';
export {
  evaluateRoadConvoySupport,
  prepareRoadConvoyRoute,
  roadConvoyDirectionAtDistance,
  roadConvoyPointAtDistance,
  roadConvoySweepIsSupported,
} from './road-convoy.js';
export { findWeaponImpact, resolveAimDirection, weaponMuzzlePosition, type WeaponImpact } from './weapons.js';
export type {
  CannonConfig,
  AerialPatrolDefinition,
  AerialThreatConfig,
  CollisionDamageConfig,
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  CombatFrame,
  CombatSession,
  DestructionCommit,
  Explosion,
  ExplosiveConfig,
  ExplosiveDefinition,
  ExplosiveProfile,
  GroundPatrolDefinition,
  HostileProjectileTrajectory,
  HostileWeaponConfig,
  ResourceCapacities,
  PreparedRoadConvoyRoute,
  RoadConvoyRouteDefinition,
  RoadConvoyRouteSegment,
  RoadConvoyRouteSample,
  RoadConvoySupportEvaluation,
  RoadTravelDefinition,
  RocketConfig,
  SupplyDefinition,
  ThreatAttackConfig,
  ThreatAttackProfileId,
  ThreatConfig,
  ThreatDefinition,
  ThreatProtectionClass,
} from './types.js';
