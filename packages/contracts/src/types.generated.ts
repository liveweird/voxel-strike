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
export type MissionObjective = DestroyObjective | RescueObjective | RetrieveObjective;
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
/**
 * Nonnegative integer representable exactly by JavaScript and JSON consumers.
 */
export type NonnegativeSafeInteger = number;
/**
 * Positive interaction or collision radius in world units.
 */
export type PositiveRadius = number;
/**
 * Authoritative state of one simulated projectile.
 */
export type ProjectileSnapshot = LegacyProjectileSnapshot | HostileProjectileSnapshot;
export type HostileWeaponKind =
  'machine-gun' | 'autocannon' | 'tank-shell' | 'manpad' | 'sam' | 'air-to-air-missile' | 'mortar';
/**
 * Authoritative player, combat actor, projectile, supply, and sortie status after a tick.
 */
export type CombatSnapshot = CombatSnapshotV1 | CombatSnapshotV2;
export type FailureReason = 'armor-depleted' | 'fuel-exhausted';
export type CombatEvent =
  WeaponFiredEvent | ImpactEvent | DamageAppliedEvent | ActorDestroyedEvent | SupplyCollectedEvent | SortieFailedEvent;
/**
 * Weapon discharge. Order combat events by tick and then sequence.
 */
export type WeaponFiredEvent = WeaponFiredEventV1 | HostileWeaponFiredEvent;
export type WeaponKind = 'cannon' | 'rocket' | 'enemy-round';
export type NullableStableId = StableId | null;
/**
 * Weapon impact. Order combat events by tick and then sequence.
 */
export type ImpactEvent = ImpactEventV1 | HostileImpactEvent;
/**
 * Positive integer representable exactly by JavaScript and JSON consumers.
 */
export type PositiveSafeInteger = number;
/**
 * Authoritative mission, combat, objective, extraction, and terminal state after a tick.
 */
export type SortieSnapshot = SortieSnapshotV1 | SortieSnapshotV2;
export type SortieEvent = CombatEvent | ObjectiveCompleted | SortieCompleted;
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
 * Schema revision 1.2.0 for the Voxel Strike simulation, with legacy and current sortie saves and typed hostile weapons.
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
  biome: 'desert';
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
  /**
   * @minItems 1
   * @maxItems 64
   */
  targetIds: [StableId, ...StableId[]];
  requiredCount: number;
}
export interface RescueObjective {
  id: StableId;
  type: 'rescue';
  personId: StableId;
  pickupPosition: WorldVector3;
}
export interface RetrieveObjective {
  id: StableId;
  type: 'retrieve';
  itemId: StableId;
  pickupPosition: WorldVector3;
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
 * Pilot controls plus an optional resolved world-space aim point.
 */
export interface SortieInput {
  flight: FlightInput;
  aimPoint: NullableWorldVector3;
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
}
/**
 * Authoritative state needed to render and telegraph one hostile threat.
 */
export interface ThreatSnapshot {
  id: StableId;
  position: WorldVector3;
  radius: PositiveRadius;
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
 * Authoritative state of a typed hostile projectile.
 */
export interface HostileProjectileSnapshot {
  id: StableId;
  ownerId: StableId;
  kind: HostileWeaponKind;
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
  weapon: HostileWeaponKind;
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
  weapon: HostileWeaponKind;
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
 * Authoritative completion and interaction progress for one mission objective.
 */
export interface ObjectiveProgress {
  id: StableId;
  type: 'destroy' | 'rescue' | 'retrieve';
  status: 'pending' | 'complete';
  completedCount: NonnegativeSafeInteger;
  requiredCount: PositiveSafeInteger;
  interactionTicks: NonnegativeSafeInteger;
  requiredInteractionTicks: NonnegativeSafeInteger;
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
