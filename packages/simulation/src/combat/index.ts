export { AERIAL_THREAT_CONFIG, COLLISION_DAMAGE_CONFIG, DEFAULT_COMBAT_CONFIG } from './config.js';
export { addScaled, intersectSegmentSphere } from './intersections.js';
export {
  MISSILE_ACQUIRE_TOLERANCE,
  MISSILE_MAX_LOCK_RANGE,
  MISSILE_RETAIN_TOLERANCE,
  missileAmmoResource,
  type MissileAmmoResource,
} from './missile-targeting.js';
export { createCombatSession } from './session.js';
export {
  evaluateRoadConvoySupport,
  prepareRoadConvoyRoute,
  roadConvoyDirectionAtDistance,
  roadConvoyPointAtDistance,
  roadConvoySweepIsSupported,
} from './road-convoy.js';
export { intersectVehicle, modelPointToWorld, weaponAimPoint } from './vehicle-hits.js';
export { cannonOrigin } from './muzzles.js';
export { findWeaponImpact, resolveAimDirection, weaponMuzzlePosition, type WeaponImpact } from './weapons.js';
export type {
  AmmoDropConfig,
  AmmoDropDefinition,
  AirfieldResponseDefinition,
  AirfieldResponseSnapshot,
  CannonConfig,
  CargoDropDefinition,
  AerialPatrolDefinition,
  AerialThreatConfig,
  CollisionDamageConfig,
  CombatConfig,
  CountermeasureConfig,
  CombatDefinition,
  CombatEnvironment,
  CombatFrame,
  CombatSession,
  DestructionCommit,
  DefenseDefinition,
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
  SceneryFireConfig,
  SceneryFireDamage,
  SupplyDefinition,
  ThreatAttackConfig,
  ThreatAttackProfileId,
  ThreatConfig,
  ThreatDefinition,
  ThreatProtectionClass,
} from './types.js';
