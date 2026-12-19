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

/**
 * Version 1.0.0 serialized boundaries for the Voxel Strike simulation.
 */
export interface VoxelStrikeContracts {
  materialDefinition: MaterialDefinition;
  missionDefinition: MissionDefinition;
  flightInput: FlightInput;
  flightCommand: FlightCommand;
  flightSnapshot: FlightSnapshot;
  gameEvent: GameEvent;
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
 * Integer voxel or chunk-grid coordinate. A voxel cell occupies [x,x+1) x [y,y+1) x [z,z+1).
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
