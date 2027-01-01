import type {
  CombatEvent,
  CombatSnapshot,
  CountermeasureDecoySnapshot,
  ExplosiveKind,
  ExplosiveSnapshot,
  FlightSnapshot,
  HostileWeaponKind,
  MissileMode,
  PlayerResources,
  SceneryFireKind,
  SceneryFireSnapshot,
  SortieCommand,
  StableId,
  TypedProjectileWeaponKind,
  VehicleHitBoxes,
  VoxelCoordinate,
  WorldVector3,
} from '@voxel-strike/contracts';
import type { RemovedVoxel, StructureFragment, VoxelHit } from '@voxel-strike/voxels';

import type { FlightConfig, FlightEnvironment, FlightSpawn } from '../types.js';

export interface Explosion {
  readonly center: Readonly<WorldVector3>;
  readonly radius: number;
  readonly strength: number;
}

export interface DestructionCommit {
  readonly center: Readonly<WorldVector3>;
  readonly revision: number;
  readonly dirtyChunks: readonly string[];
  readonly removedVoxels: readonly RemovedVoxel[];
  readonly fragments: readonly StructureFragment[];
  readonly pendingStructureIds: readonly StableId[];
  /** Latest post-commit anchor for every combustible owner touched by this terrain edit. */
  readonly sceneryFireDamage?: readonly SceneryFireDamage[];
}

export interface SceneryFireDamage {
  readonly id: StableId;
  readonly kind: SceneryFireKind;
  /** Null when the owner has no surviving combustible voxel after this commit. */
  readonly position: Readonly<WorldVector3> | null;
}

export interface CombatEnvironment extends FlightEnvironment {
  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): Readonly<VoxelHit> | undefined;
  destroyTerrain(explosion: Explosion): DestructionCommit;
  continueDestruction(): DestructionCommit | undefined;
  structureVoxelCount?(id: StableId): number | undefined;
  structureContainsVoxel?(id: StableId, voxel: Readonly<VoxelCoordinate>): boolean;
  destroyStructure?(id: StableId): DestructionCommit;
}

export type ResourceCapacities = PlayerResources;

/** Internal authored movement loop for a ground threat. Not part of serialized snapshots. */
export interface GroundPatrolDefinition {
  readonly kind: 'scout-loop';
  readonly waypoints: readonly Readonly<{ x: number; z: number }>[];
  readonly speedPerTick: number;
}

/** Internal authored movement loop for an airborne threat. Not part of serialized snapshots. */
export interface AerialPatrolDefinition {
  readonly kind: 'helicopter-patrol';
  readonly waypoints: readonly Readonly<{ x: number; z: number }>[];
}

/** Authored open road followed by a convoy without wrapping at its endpoint. */
export interface RoadConvoyRouteDefinition {
  readonly id: StableId;
  readonly waypoints: readonly Readonly<{ x: number; z: number }>[];
  readonly speedPerTick: number;
  readonly footprintRadius: number;
  readonly spacing: number;
}

export interface RoadTravelDefinition {
  readonly routeId: StableId;
  readonly initialDistance: number;
}

export interface RoadConvoySupportEvaluation {
  readonly position: Readonly<WorldVector3>;
  readonly supported: boolean;
}

export interface PreparedRoadConvoyRoute {
  readonly id: StableId;
  readonly waypoints: readonly Readonly<{ x: number; z: number }>[];
  readonly speedPerTick: number;
  readonly footprintRadius: number;
  readonly spacing: number;
  readonly totalDistance: number;
  readonly terrainCellSize: 1 | 0.5 | 0.25;
  readonly segments: readonly RoadConvoyRouteSegment[];
  readonly baselineColumns: readonly Readonly<{ x: number; z: number; height: number }>[];
  readonly baselineByColumn: ReadonlyMap<string, number>;
  /** Private-by-convention immutable preparation data; callers must not author it. */
  readonly samples: readonly RoadConvoyRouteSample[];
}

export interface RoadConvoyRouteSegment {
  readonly startDistance: number;
  readonly endDistance: number;
  readonly start: Readonly<{ x: number; z: number }>;
  readonly end: Readonly<{ x: number; z: number }>;
}

export interface RoadConvoyRouteSample {
  readonly distance: number;
  readonly position: Readonly<WorldVector3>;
}

export interface ThreatDefinition {
  readonly id: StableId;
  readonly position: Readonly<WorldVector3>;
  /** Authored placement radius and ground center height. Also the default hit radius. */
  readonly radius: number;
  /** Optional weapon sphere override, independent of terrain support and road clearance. */
  readonly weaponHitRadius?: number;
  /** Local hull and attachments. When present these replace the sphere for direct hits. */
  readonly weaponHitBoxes?: VehicleHitBoxes;
  /** Model-space launch points in firing order. Aircraft can also carry separate rocket pods. */
  readonly weaponMuzzles?: ThreatMuzzles;
  /** Rotate the whole ground model to aim when it has no separate weapon pivot. */
  readonly aimsAtRoot?: boolean;
  readonly armor: number;
  /** Internal damage-response category. Omitted definitions retain the published uniform damage rules. */
  readonly protectionClass?: ThreatProtectionClass;
  readonly patrol?: GroundPatrolDefinition;
  readonly aerial?: AerialPatrolDefinition;
  readonly roadTravel?: RoadTravelDefinition;
  /** Optional fictional ground-actor attack profile; absent uses the published global tuning. */
  readonly attackProfile?: ThreatAttackProfileId | 'passive';
  /** Versioned hostile loadout. Omitted definitions retain the published generic enemy round. */
  readonly hostileWeapon?: HostileWeaponKind;
  /** Authoritative ground support footprint, independent of the spherical weapon-hit radius. */
  readonly groundFootprintRadius?: number;
}

export interface ThreatConfig {
  readonly detectionRange: number;
  readonly windupTicks: number;
  readonly cooldownTicks: number;
  readonly projectileSpeedPerTick: number;
  readonly projectileLifetimeTicks: number;
  readonly projectileDamage: number;
  readonly playerCollisionRadius: number;
  /** Optional second weapon target behind the player along the flight heading. */
  readonly playerTail?: Readonly<{ behind: number; height: number; radius: number }>;
  /** Local hull and attachments that replace the player spheres for direct hits. */
  readonly playerHitBoxes?: Readonly<VehicleHitBoxes>;
  readonly supportTolerance: number;
  readonly activeProjectileLimit: number;
}

export type ThreatAttackProfileId = 'infantry' | 'armored' | 'air-defense' | 'strategic-defense';

export type ThreatProtectionClass = 'unarmored' | 'light' | 'heavy' | 'aircraft';

export type ThreatAttackConfig = Pick<
  ThreatConfig,
  | 'detectionRange'
  | 'windupTicks'
  | 'cooldownTicks'
  | 'projectileSpeedPerTick'
  | 'projectileLifetimeTicks'
  | 'projectileDamage'
>;

export type HostileProjectileTrajectory = 'straight' | 'guided' | 'ballistic';

/** Complete launch-time tuning for one typed hostile weapon. */
export interface HostileWeaponConfig extends ThreatAttackConfig {
  readonly trajectory: HostileProjectileTrajectory;
  readonly burstCount: number;
  readonly burstIntervalTicks: number;
  readonly turnRateRadiansPerTick: number;
  readonly gravityPerTick: number;
  readonly blastRadius: number;
}

export interface SupplyDefinition {
  readonly id: StableId;
  readonly position: Readonly<WorldVector3>;
  readonly radius: number;
  readonly interactionTicks: number;
  readonly resources: Partial<PlayerResources>;
}

/** Authored recurring ammunition delivery with two deterministic landing alternatives. */
export interface AmmoDropDefinition {
  readonly id: StableId;
  /** Ground-surface positions; the collectible hover position is derived at runtime. */
  readonly landingSites: readonly [Readonly<WorldVector3>, Readonly<WorldVector3>];
  readonly radius: number;
  readonly interactionTicks: number;
  readonly resources: Readonly<Pick<PlayerResources, 'cannonAmmo' | 'rockets'>>;
}

/** Authored one-shot salvage carried by an existing ground convoy actor. */
export interface CargoDropDefinition {
  readonly carrierId: StableId;
  readonly supplyId: StableId;
  readonly radius: number;
  readonly interactionTicks: number;
  readonly resources: Readonly<
    Partial<Pick<PlayerResources, 'armor' | 'fuelTicks' | 'cannonAmmo' | 'rockets'>>
  >;
  readonly excludedAreas: readonly Readonly<{
    position: Readonly<WorldVector3>;
    radius: number;
  }>[];
}

export interface ExplosiveDefinition {
  readonly id: StableId;
  readonly kind: ExplosiveKind;
  readonly position: Readonly<WorldVector3>;
}

export interface ExplosiveProfile {
  readonly ignitionLossPercent: number;
  readonly ignitionDelayTicks: number;
  readonly blastRadius: number;
  readonly blastStrength: number;
  readonly maximumDamage: number;
}

export interface ExplosiveConfig {
  readonly minimumDetonationIntervalTicks: number;
  readonly profiles: Readonly<Record<ExplosiveKind, Readonly<ExplosiveProfile>>>;
}

export interface CombatDefinition {
  readonly playerId: StableId;
  readonly flightSpawn: FlightSpawn;
  readonly resources: Readonly<PlayerResources>;
  readonly resourceCapacities: Readonly<ResourceCapacities>;
  readonly roadRoutes?: readonly RoadConvoyRouteDefinition[];
  readonly threats?: readonly ThreatDefinition[];
  readonly supplies?: readonly SupplyDefinition[];
  readonly cargoDrops?: readonly CargoDropDefinition[];
  readonly ammoDrop?: AmmoDropDefinition;
  readonly explosives?: readonly ExplosiveDefinition[];
  readonly airfieldResponse?: Readonly<AirfieldResponseDefinition>;
  readonly defense?: Readonly<DefenseDefinition>;
  readonly missileGroundTargets?: readonly Readonly<{ id: StableId; position: WorldVector3 }>[];
}

export interface DefenseDefinition {
  readonly targetId: StableId;
  readonly position: Readonly<WorldVector3>;
  readonly targetHealth: number;
  readonly durationTicks: number;
  readonly activationRadius: number;
  readonly waves: readonly Readonly<{
    readonly offsetTicks: number;
    readonly threatIds: readonly StableId[];
  }>[];
}

/** Authored one-shot launch of an existing aerial actor from a defended installation. */
export interface AirfieldResponseDefinition {
  readonly aircraftId: StableId;
  readonly installationId: StableId;
  readonly triggerTargetIds: readonly StableId[];
  readonly launchPad: Readonly<{
    /** Authoritative ground center; the parked aircraft center is 1.1 units above it. */
    position: Readonly<WorldVector3>;
    radius: number;
  }>;
  readonly launchDelayTicks: number;
}

export interface AirfieldResponseSnapshot {
  readonly formatVersion: '1.0.0';
  readonly aircraftId: StableId;
  readonly installationId: StableId;
  readonly phase: 'ready' | 'warning' | 'takeoff' | 'active' | 'destroyed';
  readonly launchTicksRemaining: number;
  /** True only after authoritative upward movement has lifted the aircraft from its pad. */
  readonly lifted: boolean;
}

export interface CannonConfig {
  readonly range: number;
  readonly damage: number;
  readonly cooldownTicks: number;
  readonly terrainBlastRadius: number;
  readonly terrainBlastStrength: number;
}

export interface RocketConfig {
  readonly speedPerTick: number;
  readonly lifetimeTicks: number;
  readonly cooldownTicks: number;
  readonly activeLimit: number;
  readonly blastRadius: number;
  readonly blastStrength: number;
  readonly maximumDamage: number;
}

/** Armor damage from an actual inward normal-speed terrain impact. */
export interface CollisionDamageConfig {
  readonly minimumSpeed: number;
  readonly damagePerSpeed: number;
  readonly maxDamage: number;
  readonly graceTicks: number;
}

/** Deterministic arcade movement and engagement tuning for airborne threats. */
export interface AerialThreatConfig {
  readonly flight: Readonly<FlightConfig>;
  readonly collisionDamage: Readonly<CollisionDamageConfig>;
  readonly standoffDistance: number;
  readonly standoffTolerance: number;
  readonly leashDistance: number;
  readonly engagementTicks: number;
  readonly lineOfSightLossTicks: number;
  readonly waypointArrivalDistance: number;
  readonly returnArrivalDistance: number;
}

export interface ThreatMuzzles {
  readonly points: readonly Readonly<WorldVector3>[];
  readonly rockets?: readonly Readonly<WorldVector3>[];
}

export interface PlayerMuzzles {
  readonly cannon: Readonly<WorldVector3>;
  readonly rockets: readonly Readonly<WorldVector3>[];
  readonly missiles: readonly Readonly<WorldVector3>[];
}

export interface CombatConfig {
  readonly playerMuzzles?: PlayerMuzzles;
  readonly flight: Readonly<FlightConfig>;
  readonly cannon: Readonly<CannonConfig>;
  readonly rocket: Readonly<RocketConfig>;
  readonly threat: Readonly<ThreatConfig>;
  readonly defaultAimDistance: number;
  readonly muzzleOffsetY: number;
  readonly supplyMaximumSpeed: number;
  readonly supplyMaximumClearance: number;
  readonly collisionDamage?: Readonly<CollisionDamageConfig>;
  readonly aerial?: Readonly<AerialThreatConfig>;
  readonly threatProfiles?: Readonly<Partial<Record<ThreatAttackProfileId, Readonly<ThreatAttackConfig>>>>;
  readonly playerDamageByProtection?: Readonly<
    Record<
      ThreatProtectionClass,
      Readonly<{
        cannon: number;
        directRocket: number;
      }>
    >
  >;
  readonly hostileWeapons?: Readonly<Record<HostileWeaponKind, Readonly<HostileWeaponConfig>>>;
  readonly explosives?: Readonly<ExplosiveConfig>;
  readonly ammoDrop?: Readonly<AmmoDropConfig>;
  readonly sceneryFire?: Readonly<SceneryFireConfig>;
  readonly countermeasures?: Readonly<CountermeasureConfig>;
  readonly missileTargeting?: boolean;
}

/** Fixed-tick fictional arcade countermeasure tuning in arbitrary game units. */
export interface CountermeasureConfig {
  readonly initialCharges: number;
  readonly maxCharges: number;
  readonly cooldownTicks: number;
  readonly durationTicks: number;
  readonly attractionRadius: number;
  readonly warningRadius: number;
  readonly supplyCharges: Readonly<Record<string, number>>;
}

export interface SceneryFireConfig {
  readonly durationTicks: number;
  readonly maximumActive: number;
}

export interface AmmoDropConfig {
  readonly initialDelayTicks: number;
  readonly descentTicks: number;
  readonly cooldownTicks: number;
  readonly retryTicks: number;
  readonly deliveries: number;
}

export interface CombatFrame {
  readonly snapshot: CombatSnapshot;
  readonly events: readonly CombatEvent[];
  readonly dirtyChunks: readonly string[];
  readonly destructionCommits: readonly DestructionCommit[];
}

export interface CombatSession {
  getSnapshot(): CombatSnapshot;
  getAirfieldResponse(): AirfieldResponseSnapshot | undefined;
  getClearance(): number;
  step(command: SortieCommand): CombatFrame;
}

export interface MutableThreat {
  id: StableId;
  position: WorldVector3;
  radius: number;
  weaponHitRadius?: number;
  weaponHitBoxes?: VehicleHitBoxes;
  weaponMuzzles?: ThreatMuzzles;
  nextMuzzleIndex?: number;
  nextRocketIndex?: number;
  aimsAtRoot?: boolean;
  armor: number;
  protectionClass?: ThreatProtectionClass;
  aimingAt: WorldVector3 | null;
  windupTicksRemaining: number;
  readyAtTick: number;
  supportHeight: number;
  attackProfile?: ThreatAttackProfileId | 'passive';
  attackConfig: ThreatAttackConfig | null;
  hostileWeapon?: HostileWeaponKind;
  hostileConfig: HostileWeaponConfig | null;
  burstShotsRemaining: number;
  nextBurstShotAtTick: number;
  groundFootprintRadius?: number;
  defensePhase?: 'waiting' | 'active' | 'retired';
  patrol?: {
    kind: 'scout-loop';
    waypoints: Array<{ x: number; z: number }>;
    speedPerTick: number;
    nextWaypointIndex: number;
  };
  roadTravel?: {
    routeId: StableId;
    distance: number;
    parked: boolean;
  };
  aerial?: {
    flight: FlightSnapshot;
    kind: 'helicopter-patrol';
    waypoints: Array<{ x: number; z: number }>;
    nextWaypointIndex: number;
    phase: 'patrol' | 'engage' | 'return';
    engagementTicks: number;
    lineOfSightLossTicks: number;
    collisionDamageReadyAtTick: number;
    missileTargetId?: StableId;
    relayMissilesLaunched?: number;
  };
}

export interface MutableSupply {
  id: StableId;
  position: WorldVector3;
  radius: number;
  requiredInteractionTicks: number;
  interactionTicks: number;
  collected: boolean;
  resources: Partial<PlayerResources>;
  /** Dynamic caches cannot be collected on the tick in which they appear. */
  availableAfterTick?: number;
}

export interface MutableCargoDrop {
  definition: CargoDropDefinition;
  status: 'pending' | 'available' | 'lost' | 'collected';
}

export interface MutableAmmoDrop {
  definition: AmmoDropDefinition;
  phase: 'waiting' | 'descending' | 'ready' | 'delayed' | 'exhausted';
  position: WorldVector3;
  landingSiteIndex: 0 | 1;
  deliveriesCollected: number;
  deliveriesTotal: number;
  phaseStartedAtTick: number;
  phaseEndsAtTick: number | null;
}

export interface MutableProjectile {
  id: StableId;
  ownerId: StableId;
  kind: 'rocket' | 'enemy-round' | TypedProjectileWeaponKind;
  position: WorldVector3;
  velocity: WorldVector3;
  ticksRemaining: number;
  /** Internal launch-time values are projected out of public snapshots. */
  damage?: number;
  trajectory?: HostileProjectileTrajectory;
  turnRateRadiansPerTick?: number;
  gravityPerTick?: number;
  blastRadius?: number;
  guidanceTarget?: MissileTarget;
}

export interface MissileTarget {
  id: StableId;
  kind: 'threat' | 'structure' | 'relay';
  position: WorldVector3;
}

export interface MutableMissileTargeting {
  mode: MissileMode;
  target: MissileTarget | null;
  acquiredTicks: number;
  groundTargets: NonNullable<CombatDefinition['missileGroundTargets']>;
}

export type MutableExplosive = ExplosiveSnapshot;

export interface CombatState {
  flight: FlightSnapshot;
  playerHitBoxes?: VehicleHitBoxes;
  nextRocketIndex?: number;
  nextMissileIndex?: number;
  resources: PlayerResources;
  threats: MutableThreat[];
  roadRoutes: PreparedRoadConvoyRoute[];
  projectiles: MutableProjectile[];
  supplies: MutableSupply[];
  cargoDrops: MutableCargoDrop[];
  ammoDrop?: MutableAmmoDrop;
  explosives: MutableExplosive[];
  sceneryFires?: SceneryFireSnapshot[];
  status: 'active' | 'failed';
  failureReason: 'armor-depleted' | 'fuel-exhausted' | null;
  cannonReadyAtTick: number;
  rocketReadyAtTick: number;
  collisionDamageReadyAtTick: number;
  nextProjectileSequence: number;
  nextDetonationAtTick: number;
  airfieldResponse?: MutableAirfieldResponse;
  countermeasures?: MutableCountermeasures;
  defense?: MutableDefense;
  missileTargeting?: MutableMissileTargeting;
}

export interface MutableDefense {
  definition: DefenseDefinition;
  phase: 'ready' | 'active' | 'held' | 'lost';
  targetHealth: number;
  startedAtTick: number | null;
  wavesArrived: number;
  initialArmor: Record<StableId, number>;
}

export interface MutableCountermeasures {
  charges: number;
  maxCharges: number;
  readyAtTick: number;
  decoy: CountermeasureDecoySnapshot | null;
}

export interface MutableAirfieldResponse {
  aircraftId: StableId;
  installationId: StableId;
  triggerTargetIds: StableId[];
  launchPad: {
    position: WorldVector3;
    radius: number;
  };
  launchDelayTicks: number;
  phase: AirfieldResponseSnapshot['phase'];
  launchAtTick: number | null;
  initialArmor: Record<StableId, number>;
  supportCheckPending: boolean;
  lifted: boolean;
}
