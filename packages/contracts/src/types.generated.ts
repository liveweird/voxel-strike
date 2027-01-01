/**
 * Generated from schema/contracts.schema.json.
 * Run `pnpm generate` to update this file.
 * Do not edit by hand.
 */

export type FormatVersion = '1.0.0';
/**
 * Stable lowercase kebab-case identity. IDs remain unchanged across a saved sortie and replay.
 */
export type StableId = string;
export type MissionSource = SeededMissionSource | AuthoredMissionSource;
/**
 * Semantic version identifying immutable generator behavior or authored content.
 */
export type SemanticVersion = string;
export type MissionObjective =
  DestroyObjective | DestroyStructureObjective | ScanObjective | DefendObjective | RescueObjective | RetrieveObjective;
/**
 * Positive integer representable exactly by JavaScript and JSON consumers.
 */
export type PositiveSafeInteger = number;
/**
 * Positive interaction or collision radius in world units.
 */
export type PositiveRadius = number;
/**
 * Monotonic 60 Hz simulation tick, starting at zero.
 */
export type Tick = number;
export type GameEvent = VoxelChunkChanged | ObjectiveCompleted;
/**
 * Producer-assigned event order; the producer guarantees uniqueness within the tick.
 */
export type EventSequence = number;
export type NullableWorldVector3 = WorldVector3 | null;
export type GuidedMissileMode = 'guided-a2a' | 'guided-a2g';
/**
 * Nonnegative integer representable exactly by JavaScript and JSON consumers.
 */
export type NonnegativeSafeInteger = number;
/**
 * Authoritative state of one simulated projectile.
 */
export type ProjectileSnapshot = LegacyProjectileSnapshot | HostileProjectileSnapshot;
export type TypedProjectileWeaponKind = HostileWeaponKind | ('air-to-ground-missile' | 'air-to-ground-rocket');
export type HostileWeaponKind =
  'machine-gun' | 'autocannon' | 'tank-shell' | 'manpad' | 'sam' | 'air-to-air-missile' | 'mortar';
/**
 * Authoritative player, combat actor, projectile, supply, and sortie status after a tick.
 */
export type CombatSnapshot = CombatSnapshotV1 | CombatSnapshotV2 | CombatSnapshotV3;
export type FailureReason = 'armor-depleted' | 'fuel-exhausted';
/**
 * Destructible infrastructure category with authored ignition and blast behavior.
 */
export type ExplosiveKind = 'fuel-tank' | 'ammunition-store';
export type MissileMode = GuidedMissileMode | 'rocket';
export type NullableStableId = StableId | null;
/**
 * Authored combustible scenery category.
 */
export type SceneryFireKind = 'timber' | 'vegetation';
export type CombatEvent =
  | WeaponFiredEvent
  | ImpactEvent
  | DamageAppliedEvent
  | ActorDestroyedEvent
  | SupplyCollectedEvent
  | SortieFailedEvent
  | InfrastructureIgnitedEvent
  | InfrastructureDetonatedEvent;
/**
 * Weapon discharge. Order combat events by tick and then sequence.
 */
export type WeaponFiredEvent = WeaponFiredEventV1 | HostileWeaponFiredEvent;
export type WeaponKind = 'cannon' | 'rocket' | 'enemy-round';
/**
 * Weapon impact. Order combat events by tick and then sequence.
 */
export type ImpactEvent = ImpactEventV1 | HostileImpactEvent;
/**
 * Authoritative mission, combat, objective, extraction, and terminal state after a tick.
 */
export type SortieSnapshot = SortieSnapshotV1 | SortieSnapshotV2 | SortieSnapshotV3;
export type SortieEvent = CombatEvent | ObjectiveCompleted | ObjectiveFailed | SortieCompleted;
/**
 * Number of consecutive ticks sharing one canonical sortie input.
 */
export type ReplayRunCount = number;
/**
 * Strictly versioned canonical deterministic replay record from which authoritative sortie state is reconstructed.
 */
export type SortieSave = LegacySortieSave | CurrentSortieSave;
/**
 * Unsigned 32-bit integer used as a deterministic generator seed.
 */
export type Uint32 = number;
/**
 * Replay tick or command count bounded to the supported 20-minute sortie duration.
 */
export type ReplayTick = number;
/**
 * ISO 8601 UTC timestamp used only for save-list display, never simulation state.
 */
export type UtcTimestamp = string;
/**
 * Player-selected deterministic rules preset stored in current sortie saves.
 */
export type Difficulty = 'relaxed' | 'standard' | 'veteran';

/**
 * Schema revision 1.13.0 adds the next firing point index to equipped threat snapshots.
 */
export interface VoxelStrikeContracts {
  materialDefinition: MaterialDefinition;
  missionDefinition: MissionDefinition;
  flightInput: FlightInput;
  flightCommand: FlightCommand;
  flightSnapshot: FlightSnapshot;
  gameEvent: GameEvent;
  sortieInput?: SortieInput;
  sortieCommand?: SortieCommand;
  playerResources?: PlayerResources;
  vehicleHitBoxes?: VehicleHitBoxes;
  threatSnapshot?: ThreatSnapshot;
  projectileSnapshot?: ProjectileSnapshot;
  supplySnapshot?: SupplySnapshot;
  combatSnapshot?: CombatSnapshot;
  combatEvent?: CombatEvent;
  objectiveProgress?: ObjectiveProgress;
  sortieSnapshot?: SortieSnapshot;
  sortieCompleted?: SortieCompleted;
  sortieEvent?: SortieEvent;
  sortieCommandRun?: SortieCommandRun;
  sortieSave?: SortieSave;
}
/**
 * Voxel material data. Identifier zero is reserved for an empty voxel.
 */
export interface MaterialDefinition {
  formatVersion: FormatVersion;
  id: number;
  key: StableId;
  solid: boolean;
  blastResistance: number;
  color: RgbaColor;
}
/**
 * Linear RGBA fallback color; presentation may replace it with material-specific rendering.
 */
export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}
/**
 * Deterministic authored or procedurally seeded sortie definition.
 */
export interface MissionDefinition {
  formatVersion: FormatVersion;
  id: StableId;
  source: MissionSource;
  /**
   * Unsigned 32-bit deterministic seed; authored sorties use it for any procedural details.
   */
  seed: number;
  biome: 'desert' | 'forest' | 'arctic';
  /**
   * Physical mission extent in world units, independent of voxel grid density.
   */
  worldSize: {
    x: number;
    y: number;
    z: number;
  };
  spawnPosition: WorldVector3;
  extractionPosition: WorldVector3;
  /**
   * @minItems 1
   * @maxItems 32
   */
  objectives: [MissionObjective, ...MissionObjective[]];
}
/**
 * Identity of the exact procedural generator needed with the seed to reconstruct a sortie.
 */
export interface SeededMissionSource {
  type: 'seeded';
  generatorId: StableId;
  generatorVersion: SemanticVersion;
}
/**
 * Identity of the immutable authored content needed with the seed to reconstruct a sortie.
 */
export interface AuthoredMissionSource {
  type: 'authored';
  contentId: StableId;
  contentVersion: SemanticVersion;
}
/**
 * Finite position or velocity in the right-handed, Y-up world coordinate system.
 */
export interface WorldVector3 {
  x: number;
  y: number;
  z: number;
}
export interface DestroyObjective {
  id: StableId;
  type: 'destroy';
  label?: string;
  /**
   * @minItems 1
   * @maxItems 64
   */
  targetIds: [StableId, ...StableId[]];
  requiredCount: number;
}
/**
 * Destroys an authored voxel structure by removing a declared number of its initially solid cells.
 */
export interface DestroyStructureObjective {
  id: StableId;
  type: 'destroy-structure';
  label: string;
  structureId: StableId;
  targetKind: 'bridge' | 'fuel-tank' | 'communications-post' | 'radar';
  targetPosition: WorldVector3;
  initialVoxelCount: PositiveSafeInteger;
  requiredRemovedVoxels: PositiveSafeInteger;
}
/**
 * Captures one observation after a stable, framed and unobstructed fixed-tick scan.
 */
export interface ScanObjective {
  id: StableId;
  type: 'scan';
  label: string;
  targetPosition: WorldVector3;
  subjectStructureId?: StableId;
  requiredScanTicks: PositiveSafeInteger;
  maximumRange: PositiveRadius;
  framingRadius: PositiveRadius;
}
/**
 * Keeps one named allied target alive through its authored fixed-tick defense window.
 */
export interface DefendObjective {
  id: StableId;
  type: 'defend';
  label: string;
  targetId: StableId;
  targetPosition: WorldVector3;
}
export interface RescueObjective {
  id: StableId;
  type: 'rescue';
  label?: string;
  personId: StableId;
  pickupPosition: WorldVector3;
  /**
   * @minItems 1
   * @maxItems 32
   */
  prerequisiteIds?: [StableId, ...StableId[]];
}
export interface RetrieveObjective {
  id: StableId;
  type: 'retrieve';
  label?: string;
  itemId: StableId;
  pickupPosition: WorldVector3;
  /**
   * @minItems 1
   * @maxItems 32
   */
  prerequisiteIds?: [StableId, ...StableId[]];
}
/**
 * One pilot input sample. A zero aim vector retains the prior aim heading.
 */
export interface FlightInput {
  move: WorldVector2;
  aim: WorldVector2;
  hover: boolean;
  firePrimary: boolean;
  fireSecondary: boolean;
  interact: boolean;
}
/**
 * Horizontal X/Z input vector. Each component is in [-1, 1]; consumers normalize magnitudes above one.
 */
export interface WorldVector2 {
  x: number;
  z: number;
}
/**
 * Pilot input assigned to a player and deterministic simulation tick.
 */
export interface FlightCommand {
  formatVersion: FormatVersion;
  type: 'flight-input';
  tick: Tick;
  playerId: StableId;
  input: FlightInput;
}
/**
 * Authoritative pilot state after the named simulation tick.
 */
export interface FlightSnapshot {
  formatVersion: FormatVersion;
  tick: Tick;
  playerId: StableId;
  position: WorldVector3;
  velocity: WorldVector3;
  /**
   * Aircraft heading in [-pi, pi), measured from +Z toward +X around +Y.
   */
  yawRadians: number;
  /**
   * Independent weapon aim heading in [-pi, pi), measured from +Z toward +X around +Y.
   */
  aimRadians: number;
  hoverActive: boolean;
}
export interface VoxelChunkChanged {
  formatVersion: FormatVersion;
  type: 'voxel-chunk-changed';
  eventId: StableId;
  tick: Tick;
  sequence: EventSequence;
  chunk: VoxelCoordinate;
  revision: number;
}
/**
 * Integer voxel or chunk-grid coordinate. A voxel cell occupies [x,x+1) x [y,y+1) x [z,z+1) in grid units; its physical edge length is defined by the content generator.
 */
export interface VoxelCoordinate {
  x: number;
  y: number;
  z: number;
}
export interface ObjectiveCompleted {
  formatVersion: FormatVersion;
  type: 'objective-completed';
  eventId: StableId;
  tick: Tick;
  sequence: EventSequence;
  missionId: StableId;
  objectiveId: StableId;
}
/**
 * Pilot controls, world-space aim points, optional guided weapon mode and optional countermeasure attempt.
 */
export interface SortieInput {
  flight: FlightInput;
  aimPoint: NullableWorldVector3;
  missileMode?: GuidedMissileMode;
  missileAimPoint?: NullableWorldVector3;
  deployCountermeasure?: true;
}
/**
 * One deterministic sortie input assigned to a player and simulation tick.
 */
export interface SortieCommand {
  formatVersion: FormatVersion;
  type: 'sortie-input';
  tick: Tick;
  playerId: StableId;
  input: SortieInput;
}
/**
 * Authoritative consumable and survivability counters for the local player.
 */
export interface PlayerResources {
  armor: NonnegativeSafeInteger;
  fuelTicks: NonnegativeSafeInteger;
  cannonAmmo: NonnegativeSafeInteger;
  rockets: NonnegativeSafeInteger;
  airToAirMissiles?: NonnegativeSafeInteger;
  airToGroundMissiles?: NonnegativeSafeInteger;
}
/**
 * Fixed-tick model pose in radians. The model origin is height units below the actor, with zero offset for aircraft. The first box is the hull.
 */
export interface VehicleHitBoxes {
  height: number;
  yaw: number;
  pitch: number;
  bank?: number;
  swivelYaw: number;
  pivot: WorldVector3;
  /**
   * @minItems 1
   * @maxItems 16
   */
  boxes:
    | [VehicleHitBox]
    | [VehicleHitBox, VehicleHitBox]
    | [VehicleHitBox, VehicleHitBox, VehicleHitBox]
    | [VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox]
    | [VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox]
    | [VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox]
    | [VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox, VehicleHitBox]
    | [
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox
      ]
    | [
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox
      ]
    | [
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox
      ]
    | [
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox
      ]
    | [
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox
      ]
    | [
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox
      ]
    | [
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox
      ]
    | [
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox
      ]
    | [
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox,
        VehicleHitBox
      ];
}
/**
 * A box in neutral model coordinates, optionally pitched about its center and attached to the swivel.
 */
export interface VehicleHitBox {
  center: WorldVector3;
  halfExtents: {
    x: PositiveRadius;
    y: PositiveRadius;
    z: PositiveRadius;
  };
  swivel?: boolean;
  pitch?: number;
}
/**
 * Authoritative state needed to render and telegraph one hostile threat.
 */
export interface ThreatSnapshot {
  id: StableId;
  position: WorldVector3;
  radius: PositiveRadius;
  weaponHitBoxes?: VehicleHitBoxes;
  nextMuzzleIndex?: number;
  armor: NonnegativeSafeInteger;
  aimingAt: NullableWorldVector3;
  windupTicksRemaining: NonnegativeSafeInteger;
}
/**
 * Authoritative state of one simulated projectile.
 */
export interface LegacyProjectileSnapshot {
  id: StableId;
  ownerId: StableId;
  kind: 'rocket' | 'enemy-round';
  position: WorldVector3;
  velocity: WorldVector3;
  ticksRemaining: NonnegativeSafeInteger;
}
/**
 * Authoritative state of a typed projectile.
 */
export interface HostileProjectileSnapshot {
  id: StableId;
  ownerId: StableId;
  kind: TypedProjectileWeaponKind;
  position: WorldVector3;
  velocity: WorldVector3;
  ticksRemaining: NonnegativeSafeInteger;
}
/**
 * Authoritative state of one collectible supply cache.
 */
export interface SupplySnapshot {
  id: StableId;
  position: WorldVector3;
  radius: PositiveRadius;
  collected: boolean;
  interactionTicks: NonnegativeSafeInteger;
}
/**
 * Authoritative player, combat actor, projectile, supply, and sortie status after a tick.
 */
export interface CombatSnapshotV1 {
  formatVersion: FormatVersion;
  tick: Tick;
  flight: FlightSnapshot;
  resources: PlayerResources;
  threats: ThreatSnapshot[];
  projectiles: LegacyProjectileSnapshot[];
  supplies: SupplySnapshot[];
  status: 'active' | 'failed';
  failureReason: FailureReason | null;
}
/**
 * Combat state with typed hostile projectile kinds.
 */
export interface CombatSnapshotV2 {
  formatVersion: '2.0.0';
  tick: Tick;
  flight: FlightSnapshot;
  resources: PlayerResources;
  threats: ThreatSnapshot[];
  projectiles: ProjectileSnapshot[];
  supplies: SupplySnapshot[];
  status: 'active' | 'failed';
  failureReason: FailureReason | null;
}
/**
 * Combat state with typed hostile weapons and authoritative explosive infrastructure.
 */
export interface CombatSnapshotV3 {
  formatVersion: '3.0.0';
  tick: Tick;
  flight: FlightSnapshot;
  resources: PlayerResources;
  threats: ThreatSnapshot[];
  projectiles: ProjectileSnapshot[];
  supplies: SupplySnapshot[];
  /**
   * @maxItems 16
   */
  explosives:
    | []
    | [ExplosiveSnapshot]
    | [ExplosiveSnapshot, ExplosiveSnapshot]
    | [ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot]
    | [ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot]
    | [ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot]
    | [ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot, ExplosiveSnapshot]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ]
    | [
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot,
        ExplosiveSnapshot
      ];
  ammoDrop?: AmmoDropSnapshot;
  playerHitBoxes?: VehicleHitBoxes;
  countermeasures?: CountermeasureSnapshot;
  missileTargeting?: MissileTargetingSnapshot;
  /**
   * @maxItems 12
   */
  sceneryFires?:
    | []
    | [SceneryFireSnapshot]
    | [SceneryFireSnapshot, SceneryFireSnapshot]
    | [SceneryFireSnapshot, SceneryFireSnapshot, SceneryFireSnapshot]
    | [SceneryFireSnapshot, SceneryFireSnapshot, SceneryFireSnapshot, SceneryFireSnapshot]
    | [SceneryFireSnapshot, SceneryFireSnapshot, SceneryFireSnapshot, SceneryFireSnapshot, SceneryFireSnapshot]
    | [
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot
      ]
    | [
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot
      ]
    | [
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot
      ]
    | [
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot
      ]
    | [
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot
      ]
    | [
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot
      ]
    | [
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot,
        SceneryFireSnapshot
      ];
  defense?: DefenseSnapshot;
  status: 'active' | 'failed';
  failureReason: FailureReason | null;
}
/**
 * Authoritative lifecycle and owned-voxel state for one explosive structure.
 */
export interface ExplosiveSnapshot {
  id: StableId;
  kind: ExplosiveKind;
  position: WorldVector3;
  initialVoxelCount: number;
  remainingVoxelCount: number;
  status: 'intact' | 'burning' | 'detonated';
  readyAtTick: Tick | null;
}
/**
 * Authoritative lifecycle of the sortie's renewable ammunition drop. Position is the terrain landing point.
 */
export interface AmmoDropSnapshot {
  id: StableId;
  position: WorldVector3;
  phase: 'waiting' | 'descending' | 'ready' | 'delayed' | 'exhausted';
  deliveriesCollected: number;
  deliveriesTotal: number;
  phaseStartedAtTick: Tick;
  phaseEndsAtTick: Tick | null;
}
/**
 * Fixed-tick charge reserve, cooldown, incoming guided missile count and active decoy.
 */
export interface CountermeasureSnapshot {
  charges: number;
  maxCharges: number;
  readyAtTick: Tick;
  incoming: number;
  decoy: CountermeasureDecoySnapshot | null;
}
/**
 * One active arcade decoy and the projectile IDs currently tracking it.
 */
export interface CountermeasureDecoySnapshot {
  position: WorldVector3;
  deployedAtTick: Tick;
  expiresAtTick: Tick;
  divertedProjectileIds: StableId[];
}
/**
 * Current guided weapon acquisition and hostile aircraft targeting the player.
 */
export interface MissileTargetingSnapshot {
  mode: MissileMode;
  targetId: NullableStableId;
  targetPosition: NullableWorldVector3;
  acquiredTicks: NonnegativeSafeInteger;
  requiredTicks: PositiveSafeInteger;
  hostileLockCount: NonnegativeSafeInteger;
}
/**
 * A live fire anchored to surviving owned scenery at the current simulation tick.
 */
export interface SceneryFireSnapshot {
  id: StableId;
  kind: SceneryFireKind;
  position: WorldVector3;
  ignitedAtTick: Tick;
  expiresAtTick: Tick;
}
/**
 * Authoritative fixed-tick state for one bounded allied-target defense.
 */
export interface DefenseSnapshot {
  targetId: StableId;
  targetPosition: WorldVector3;
  targetHealth: NonnegativeSafeInteger;
  maximumTargetHealth: PositiveSafeInteger;
  ticksRemaining: NonnegativeSafeInteger;
  nextWaveTicks: NonnegativeSafeInteger | null;
  wavesArrived: number;
  totalWaves: number;
  phase: 'ready' | 'active' | 'held' | 'lost';
}
/**
 * Weapon discharge. Order combat events by tick and then sequence.
 */
export interface WeaponFiredEventV1 {
  formatVersion: FormatVersion;
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'weapon-fired';
  shooterId: StableId;
  weapon: WeaponKind;
  origin: WorldVector3;
  direction: WorldVector3;
  projectileId: NullableStableId;
}
/**
 * Typed hostile weapon launch; a launched projectile always has an identity.
 */
export interface HostileWeaponFiredEvent {
  formatVersion: '2.0.0';
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'weapon-fired';
  shooterId: StableId;
  weapon: TypedProjectileWeaponKind;
  origin: WorldVector3;
  direction: WorldVector3;
  projectileId: StableId;
}
/**
 * Weapon impact. Order combat events by tick and then sequence.
 */
export interface ImpactEventV1 {
  formatVersion: FormatVersion;
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'impact';
  weapon: WeaponKind;
  position: WorldVector3;
  normal: WorldVector3;
  targetId: NullableStableId;
}
/**
 * Typed hostile projectile impact with stable projectile and shooter attribution.
 */
export interface HostileImpactEvent {
  formatVersion: '2.0.0';
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'impact';
  weapon: TypedProjectileWeaponKind;
  position: WorldVector3;
  normal: WorldVector3;
  targetId: NullableStableId;
  shooterId: StableId;
  projectileId: StableId;
}
/**
 * Applied armor damage. Order combat events by tick and then sequence.
 */
export interface DamageAppliedEvent {
  formatVersion: FormatVersion;
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'damage-applied';
  targetId: StableId;
  amount: NonnegativeSafeInteger;
  armorRemaining: NonnegativeSafeInteger;
}
/**
 * Actor destruction. Order combat events by tick and then sequence.
 */
export interface ActorDestroyedEvent {
  formatVersion: FormatVersion;
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'actor-destroyed';
  targetId: StableId;
}
/**
 * Supply collection. Order combat events by tick and then sequence.
 */
export interface SupplyCollectedEvent {
  formatVersion: FormatVersion;
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'supply-collected';
  supplyId: StableId;
}
/**
 * Terminal sortie failure. Order combat events by tick and then sequence.
 */
export interface SortieFailedEvent {
  formatVersion: FormatVersion;
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'sortie-failed';
  reason: FailureReason;
}
/**
 * An explosive structure crossed its voxel-loss threshold and entered its fuse delay.
 */
export interface InfrastructureIgnitedEvent {
  formatVersion: '3.0.0';
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'infrastructure-ignited';
  structureId: StableId;
  kind: ExplosiveKind;
  position: WorldVector3;
  readyAtTick: Tick;
}
/**
 * An explosive structure detonated after its fuse and global spacing requirements.
 */
export interface InfrastructureDetonatedEvent {
  formatVersion: '3.0.0';
  tick: Tick;
  sequence: EventSequence;
  eventId: StableId;
  type: 'infrastructure-detonated';
  structureId: StableId;
  kind: ExplosiveKind;
  position: WorldVector3;
  radius: PositiveRadius;
}
/**
 * Authoritative completion and interaction progress for one mission objective.
 */
export interface ObjectiveProgress {
  id: StableId;
  type: 'destroy' | 'destroy-structure' | 'scan' | 'defend' | 'rescue' | 'retrieve';
  status: 'pending' | 'complete';
  completedCount: NonnegativeSafeInteger;
  requiredCount: PositiveSafeInteger;
  interactionTicks: NonnegativeSafeInteger;
  requiredInteractionTicks: NonnegativeSafeInteger;
  scanState?: 'out-of-range' | 'unframed' | 'obstructed' | 'unstable' | 'ready' | 'scanning' | 'captured' | 'lost';
}
/**
 * Authoritative mission, combat, objective, extraction, and terminal state after a tick.
 */
export interface SortieSnapshotV1 {
  formatVersion: FormatVersion;
  missionId: StableId;
  combat: CombatSnapshotV1;
  objectives: ObjectiveProgress[];
  status: 'active' | 'failed' | 'succeeded';
  extractionTicks: NonnegativeSafeInteger;
  requiredExtractionTicks: PositiveSafeInteger;
}
/**
 * Mission state with typed hostile projectile combat state.
 */
export interface SortieSnapshotV2 {
  formatVersion: '2.0.0';
  missionId: StableId;
  combat: CombatSnapshotV2;
  objectives: ObjectiveProgress[];
  status: 'active' | 'failed' | 'succeeded';
  extractionTicks: NonnegativeSafeInteger;
  requiredExtractionTicks: PositiveSafeInteger;
}
/**
 * Mission state with authoritative explosive infrastructure combat state.
 */
export interface SortieSnapshotV3 {
  formatVersion: '3.0.0';
  missionId: StableId;
  combat: CombatSnapshotV3;
  objectives: ObjectiveProgress[];
  status: 'active' | 'failed' | 'succeeded';
  extractionTicks: NonnegativeSafeInteger;
  requiredExtractionTicks: PositiveSafeInteger;
}
/**
 * Terminal event emitted once a sortie satisfies its objectives and extraction requirement.
 */
export interface SortieCompleted {
  formatVersion: FormatVersion;
  type: 'sortie-completed';
  eventId: StableId;
  tick: Tick;
  sequence: EventSequence;
  missionId: StableId;
}
/**
 * Terminal failure of a required mission objective.
 */
export interface ObjectiveFailed {
  formatVersion: FormatVersion;
  type: 'objective-failed';
  eventId: StableId;
  tick: Tick;
  sequence: EventSequence;
  missionId: StableId;
  objectiveId: StableId;
  reason: 'subject-lost' | 'target-lost';
}
/**
 * Run-length encoded canonical sortie input applied for one or more consecutive ticks.
 */
export interface SortieCommandRun {
  count: ReplayRunCount;
  input: SortieInput;
}
/**
 * Legacy save format published with Voxel Strike v0.5.0. Difficulty was implicit in the rules version.
 */
export interface LegacySortieSave {
  formatVersion: '1.0.0';
  generatorId: StableId;
  generatorVersion: SemanticVersion;
  rulesVersion: SemanticVersion;
  seed: Uint32;
  missionId: StableId;
  playerId: StableId;
  lastTick: ReplayTick;
  /**
   * @maxItems 72000
   */
  commandRuns: SortieCommandRun[];
  savedAt: UtcTimestamp;
}
/**
 * Current deterministic replay record with an explicit rules difficulty preset.
 */
export interface CurrentSortieSave {
  formatVersion: '2.0.0';
  generatorId: StableId;
  generatorVersion: SemanticVersion;
  rulesVersion: SemanticVersion;
  difficulty: Difficulty;
  seed: Uint32;
  missionId: StableId;
  playerId: StableId;
  lastTick: ReplayTick;
  /**
   * @maxItems 72000
   */
  commandRuns: SortieCommandRun[];
  savedAt: UtcTimestamp;
}
