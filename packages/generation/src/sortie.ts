import {
  CONTRACT_FORMAT_VERSION,
  SIMULATION_TICKS_PER_SECOND,
  type MaterialDefinition,
  type HostileWeaponKind,
  type MissionDefinition,
  type MissionObjective,
  type VoxelCoordinate,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type {
  CombatDefinition,
  GroundPatrolDefinition,
  SupplyDefinition,
  ThreatDefinition,
  ThreatProtectionClass,
} from '@voxel-strike/simulation';
import {
  TERRAIN_HEIGHTFIELD_NO_CAP,
  VoxelWorld,
  surfaceHeight,
  type StructureDefinition,
  type TerrainHeightfield,
  type VoxelEdit,
} from '@voxel-strike/voxels';

import { DESERT_DETAIL_MATERIALS, decorateDesert } from './desert-vegetation.js';
import { FOREST_MATERIALS, decorateForest } from './forest-vegetation.js';
import { ARCTIC_CONIFER_MATERIALS, addArcticConifers } from './arctic-vegetation.js';
import {
  expandedRoadRoutes,
  expandedRoadSegments as createExpandedRoadSegments,
} from './battlefield-infrastructure.js';
import { rebuildMilitaryInstallations } from './military-camps.js';
import { addExpandedHydrology } from './hydrology.js';
import { EXPLOSIVE_INSTALLATION_MATERIALS, addExplosiveInstallations } from './explosive-installations.js';
import { INSTALLATION_MATERIALS } from './installation-modules.js';
import { addMilitaryInstallations } from './military-installations.js';
import { addRoadConvoy, captureRoadNetwork, type CapturedRoadNetwork } from './road-convoys.js';
import { addConvoyCargo, refreshConvoyCargoExclusions } from './convoy-cargo.js';
import { addAirfieldResponse } from './airfield-response.js';
import { addLargeBattlefieldEncounters } from './large-battlefield-encounters.js';
import { addLargeCheckpointInfrastructure } from './large-checkpoint-infrastructure.js';
import { addWideInstallationHoverPads } from './wide-installation-hover-pads.js';
import { addStrategicFieldBattery } from './strategic-field-battery.js';
import { addAmmoDrop } from './ammo-drop.js';
import { addSceneryFireOwnership } from './scenery-fire.js';
import { addFieldObjective } from './field-objectives.js';
import { addStructureObjective } from './structure-objectives.js';
import { addRecoveryObjective } from './recovery-objectives.js';
import { addReconObjective } from './recon-objectives.js';
import { addDefenseObjective } from './defense-objectives.js';
import {
  addInstallationOperations,
  installationOperationProtectedFootprints,
} from './installation-operations.js';
import { SeededRandom, assertSeed, coordinateNoise } from './random.js';
import type { GeneratedLandmark, GeneratedSortie, GroundEquipmentId } from './types.js';

export const GENERATOR_ID = 'desert-sortie-generator';
export const LEGACY_GENERATOR_VERSION = '1.0.0';
/** Compatibility alias for the original default generator. */
export const GENERATOR_VERSION = LEGACY_GENERATOR_VERSION;
export const VARIED_GENERATOR_VERSION = '1.1.0';
export const PATROL_GENERATOR_VERSION = '1.2.0';
export const RIDGE_GENERATOR_VERSION = '1.3.0';
export const HALF_RESOLUTION_GENERATOR_VERSION = '1.4.0';
export const QUARTER_RESOLUTION_GENERATOR_VERSION = '1.5.0';
export const DETAIL_HALF_GENERATOR_VERSION = '1.6.0';
export const DETAIL_QUARTER_GENERATOR_VERSION = '1.7.0';
export const AERIAL_FINE_GENERATOR_VERSION = '1.8.0';
export const AERIAL_EXTRA_FINE_GENERATOR_VERSION = '1.9.0';
export const GROUND_FINE_GENERATOR_VERSION = '1.10.0';
export const GROUND_EXTRA_FINE_GENERATOR_VERSION = '1.11.0';
export const STRATEGIC_FINE_GENERATOR_VERSION = '1.12.0';
export const STRATEGIC_EXTRA_FINE_GENERATOR_VERSION = '1.13.0';
export const ARMOR_FINE_GENERATOR_VERSION = '1.14.0';
export const ARMOR_EXTRA_FINE_GENERATOR_VERSION = '1.15.0';
export const HOSTILE_FINE_GENERATOR_VERSION = '1.16.0';
export const HOSTILE_EXTRA_FINE_GENERATOR_VERSION = '1.17.0';
export const CAMP_FINE_GENERATOR_VERSION = '1.18.0';
export const CAMP_EXTRA_FINE_GENERATOR_VERSION = '1.19.0';
export const DESERT_DETAIL_FINE_GENERATOR_VERSION = '1.20.0';
export const DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION = '1.21.0';
export const FOREST_FINE_GENERATOR_VERSION = '1.22.0';
export const FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.23.0';
export const EXPANDED_DESERT_FINE_GENERATOR_VERSION = '1.24.0';
export const EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION = '1.25.0';
export const EXPANDED_FOREST_FINE_GENERATOR_VERSION = '1.26.0';
export const EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.27.0';
export const WATER_DESERT_FINE_GENERATOR_VERSION = '1.28.0';
export const WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION = '1.29.0';
export const WATER_FOREST_FINE_GENERATOR_VERSION = '1.30.0';
export const WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.31.0';
export const BASE_DESERT_FINE_GENERATOR_VERSION = '1.32.0';
export const BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION = '1.33.0';
export const BASE_FOREST_FINE_GENERATOR_VERSION = '1.34.0';
export const BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.35.0';
export const EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION = '1.36.0';
export const EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION = '1.37.0';
export const EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION = '1.38.0';
export const EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.39.0';
export const OPERATIONS_DESERT_FINE_GENERATOR_VERSION = '1.40.0';
export const OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION = '1.41.0';
export const OPERATIONS_FOREST_FINE_GENERATOR_VERSION = '1.42.0';
export const OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.43.0';
export const CONVOY_DESERT_FINE_GENERATOR_VERSION = '1.44.0';
export const CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION = '1.45.0';
export const CONVOY_FOREST_FINE_GENERATOR_VERSION = '1.46.0';
export const CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.47.0';
export const LARGE_DESERT_FINE_GENERATOR_VERSION = '1.48.0';
export const CARGO_DESERT_FINE_GENERATOR_VERSION = '1.49.0';
export const CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION = '1.50.0';
export const CARGO_FOREST_FINE_GENERATOR_VERSION = '1.51.0';
export const CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.52.0';
export const AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION = '1.53.0';
export const AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION = '1.54.0';
export const AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION = '1.55.0';
export const AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.56.0';
export const LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION = '1.57.0';
export const CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION = '1.58.0';
export const WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION = '1.59.0';
export const STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION = '1.60.0';
export const EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION = '1.61.0';
export const EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION = '1.62.0';
export const EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION = '1.63.0';
export const EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION = '1.64.0';
export const AMMO_DROP_DESERT_FINE_GENERATOR_VERSION = '1.65.0';
export const SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION = '1.66.0';
export const COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION = '1.67.0';
export const FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION = '1.68.0';
export const STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION = '1.69.0';
export const RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION = '1.70.0';
export const RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION = '1.71.0';
export const DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION = '1.72.0';
export const ARCTIC_FINE_GENERATOR_VERSION = '1.73.0';
export const ARCTIC_EXTRA_FINE_GENERATOR_VERSION = '1.74.0';
export const LATEST_GENERATOR_VERSION = DESERT_DETAIL_FINE_GENERATOR_VERSION;
export const LATEST_EXTRA_FINE_GENERATOR_VERSION = DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION;
export const SUPPORTED_GENERATOR_VERSIONS = [
  LEGACY_GENERATOR_VERSION,
  VARIED_GENERATOR_VERSION,
  PATROL_GENERATOR_VERSION,
  RIDGE_GENERATOR_VERSION,
  HALF_RESOLUTION_GENERATOR_VERSION,
  QUARTER_RESOLUTION_GENERATOR_VERSION,
  DETAIL_HALF_GENERATOR_VERSION,
  DETAIL_QUARTER_GENERATOR_VERSION,
  AERIAL_FINE_GENERATOR_VERSION,
  AERIAL_EXTRA_FINE_GENERATOR_VERSION,
  GROUND_FINE_GENERATOR_VERSION,
  GROUND_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_FINE_GENERATOR_VERSION,
  STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
  ARMOR_FINE_GENERATOR_VERSION,
  ARMOR_EXTRA_FINE_GENERATOR_VERSION,
  HOSTILE_FINE_GENERATOR_VERSION,
  HOSTILE_EXTRA_FINE_GENERATOR_VERSION,
  CAMP_FINE_GENERATOR_VERSION,
  CAMP_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  WATER_DESERT_FINE_GENERATOR_VERSION,
  WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  WATER_FOREST_FINE_GENERATOR_VERSION,
  WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  BASE_DESERT_FINE_GENERATOR_VERSION,
  BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  BASE_FOREST_FINE_GENERATOR_VERSION,
  BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  CARGO_DESERT_FINE_GENERATOR_VERSION,
  CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CARGO_FOREST_FINE_GENERATOR_VERSION,
  CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
  WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  AMMO_DROP_DESERT_FINE_GENERATOR_VERSION,
  SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION,
  COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION,
  FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  ARCTIC_FINE_GENERATOR_VERSION,
  ARCTIC_EXTRA_FINE_GENERATOR_VERSION,
] as const;
export type SortieGeneratorVersion = (typeof SUPPORTED_GENERATOR_VERSIONS)[number];

const WORLD_SIZE = 128;
const EXPANDED_WORLD_SIZE = 256;
const LARGE_WORLD_SIZE = 512;
const TERRAIN_SCALE_FIXTURE_SIZE = 1024;
type TerrainScaleSize = typeof LARGE_WORLD_SIZE | typeof TERRAIN_SCALE_FIXTURE_SIZE;
type ExpandedWorldSize = typeof EXPANDED_WORLD_SIZE | TerrainScaleSize;
const WORLD_HEIGHT = 32;
const SAND = 1;
const ROCK = 2;
const CONCRETE = 3;
const METAL = 4;
const NORMAL_CLEARANCE = 9;
const HOVER_CLEARANCE = 3.25;

const MATERIALS: readonly MaterialDefinition[] = Object.freeze([
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: SAND,
    key: 'dune-sand',
    solid: true,
    blastResistance: 0.18,
    color: Object.freeze({ r: 0.74, g: 0.48, b: 0.22, a: 1 }),
  }),
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: ROCK,
    key: 'desert-rock',
    solid: true,
    blastResistance: 0.72,
    color: Object.freeze({ r: 0.38, g: 0.31, b: 0.24, a: 1 }),
  }),
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: CONCRETE,
    key: 'weathered-concrete',
    solid: true,
    blastResistance: 0.56,
    color: Object.freeze({ r: 0.48, g: 0.49, b: 0.44, a: 1 }),
  }),
  Object.freeze({
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: METAL,
    key: 'painted-metal',
    solid: true,
    blastResistance: 0.74,
    color: Object.freeze({ r: 0.27, g: 0.34, b: 0.29, a: 1 }),
  }),
]);
const DESERT_DETAIL_PALETTE: readonly MaterialDefinition[] = Object.freeze([
  ...MATERIALS,
  ...DESERT_DETAIL_MATERIALS,
]);
const ARCTIC_PALETTE: readonly MaterialDefinition[] = Object.freeze([
  Object.freeze({
    ...MATERIALS[0]!,
    key: 'packed-snow',
    blastResistance: 0.1,
    color: Object.freeze({ r: 0.82, g: 0.87, b: 0.92, a: 1 }),
  }),
  Object.freeze({
    ...MATERIALS[1]!,
    key: 'tundra-rock',
    color: Object.freeze({ r: 0.35, g: 0.39, b: 0.43, a: 1 }),
  }),
  ...MATERIALS.slice(2),
  ...ARCTIC_CONIFER_MATERIALS,
]);
const BASE_DESERT_PALETTE: readonly MaterialDefinition[] = Object.freeze([
  ...DESERT_DETAIL_PALETTE,
  ...INSTALLATION_MATERIALS,
]);
const BASE_FOREST_PALETTE: readonly MaterialDefinition[] = Object.freeze([
  ...FOREST_MATERIALS,
  ...INSTALLATION_MATERIALS,
]);
const EXPLOSIVE_DESERT_PALETTE: readonly MaterialDefinition[] = Object.freeze([
  ...BASE_DESERT_PALETTE,
  ...EXPLOSIVE_INSTALLATION_MATERIALS,
]);
const EXPLOSIVE_FOREST_PALETTE: readonly MaterialDefinition[] = Object.freeze([
  ...BASE_FOREST_PALETTE,
  ...EXPLOSIVE_INSTALLATION_MATERIALS,
]);

interface Point2 {
  readonly x: number;
  readonly z: number;
}

interface StructurePlacement {
  readonly definition: StructureDefinition;
  readonly center: Point2;
  readonly radius: number;
}

interface SortiePlacement {
  readonly spawn: Point2;
  readonly extraction: Point2;
  readonly pickup: Point2;
  readonly bunker: Point2;
  readonly warehouse: Point2;
  readonly tower: Point2;
  readonly wall: Point2;
  readonly forwardSupply: Point2;
  readonly deepSupply: Point2;
  readonly serviceShelter: Point2;
}

interface SortieLayout extends SortiePlacement {
  readonly id: 'crosswind' | 'crescent' | 'diagonal' | 'ridge-outpost';
}

type ThreatId = 'turret-north' | 'turret-south' | 'turret-watch';

interface SortieAssembly {
  readonly seed: number;
  readonly version: SortieGeneratorVersion;
  readonly missionId: string;
  readonly world: VoxelWorld;
  readonly placement: SortiePlacement;
  readonly contentRandom: SeededRandom;
  readonly targetIds: readonly [ThreatId, ThreatId];
  readonly patrol?: PatrolAssembly;
  readonly connectedRoads?: readonly (readonly Point2[])[];
}

interface GenerationContext {
  readonly expanded: true;
  readonly worldSize?: ExpandedWorldSize;
}

interface PatrolRoad {
  readonly waypoints: readonly [Point2, Point2, Point2, Point2];
  readonly elevationPoint: Point2;
}

interface PatrolAssembly {
  readonly road: PatrolRoad;
  readonly waypoints: GroundPatrolDefinition['waypoints'];
}

const VARIED_LAYOUTS: readonly SortieLayout[] = Object.freeze([
  Object.freeze({
    id: 'crosswind',
    spawn: { x: 20, z: 20 },
    extraction: { x: 22, z: 40 },
    pickup: { x: 46, z: 62 },
    bunker: { x: 91, z: 35 },
    warehouse: { x: 91, z: 94 },
    tower: { x: 40, z: 93 },
    wall: { x: 66, z: 70 },
    forwardSupply: { x: 51, z: 27 },
    deepSupply: { x: 108, z: 69 },
    serviceShelter: { x: 35, z: 11 },
  }),
  Object.freeze({
    id: 'crescent',
    spawn: { x: 19, z: 105 },
    extraction: { x: 39, z: 106 },
    pickup: { x: 61, z: 81 },
    bunker: { x: 95, z: 91 },
    warehouse: { x: 94, z: 34 },
    tower: { x: 41, z: 36 },
    wall: { x: 69, z: 59 },
    forwardSupply: { x: 28, z: 87 },
    deepSupply: { x: 108, z: 62 },
    serviceShelter: { x: 54, z: 116 },
  }),
  Object.freeze({
    id: 'diagonal',
    spawn: { x: 104, z: 19 },
    extraction: { x: 105, z: 40 },
    pickup: { x: 80, z: 61 },
    bunker: { x: 35, z: 92 },
    warehouse: { x: 94, z: 94 },
    tower: { x: 37, z: 34 },
    wall: { x: 60, z: 67 },
    forwardSupply: { x: 88, z: 28 },
    deepSupply: { x: 65, z: 107 },
    serviceShelter: { x: 113, z: 56 },
  }),
]);

const RIDGE_LAYOUTS: readonly SortieLayout[] = Object.freeze([
  ...VARIED_LAYOUTS,
  Object.freeze({
    id: 'ridge-outpost',
    spawn: { x: 106, z: 106 },
    extraction: { x: 86, z: 110 },
    pickup: { x: 70, z: 91 },
    bunker: { x: 31, z: 35 },
    warehouse: { x: 35, z: 91 },
    tower: { x: 90, z: 36 },
    wall: { x: 65, z: 65 },
    forwardSupply: { x: 94, z: 90 },
    deepSupply: { x: 23, z: 67 },
    serviceShelter: { x: 115, z: 78 },
  }),
]);

const TARGET_PAIRS = [
  ['turret-north', 'turret-south'],
  ['turret-north', 'turret-watch'],
  ['turret-south', 'turret-watch'],
] as const;

const PATROL_ROADS: Readonly<Record<SortieLayout['id'], PatrolRoad>> = Object.freeze({
  crosswind: Object.freeze({
    waypoints: Object.freeze([
      Object.freeze({ x: 54.5, z: 104.5 }),
      Object.freeze({ x: 68.5, z: 104.5 }),
      Object.freeze({ x: 68.5, z: 116.5 }),
      Object.freeze({ x: 54.5, z: 116.5 }),
    ] as const),
    elevationPoint: Object.freeze({ x: 61, z: 110 }),
  }),
  crescent: Object.freeze({
    waypoints: Object.freeze([
      Object.freeze({ x: 58.5, z: 16.5 }),
      Object.freeze({ x: 74.5, z: 16.5 }),
      Object.freeze({ x: 74.5, z: 26.5 }),
      Object.freeze({ x: 58.5, z: 26.5 }),
    ] as const),
    elevationPoint: Object.freeze({ x: 66, z: 21 }),
  }),
  diagonal: Object.freeze({
    waypoints: Object.freeze([
      Object.freeze({ x: 54.5, z: 85.5 }),
      Object.freeze({ x: 66.5, z: 85.5 }),
      Object.freeze({ x: 66.5, z: 95.5 }),
      Object.freeze({ x: 54.5, z: 95.5 }),
    ] as const),
    elevationPoint: Object.freeze({ x: 60, z: 90 }),
  }),
  'ridge-outpost': Object.freeze({
    waypoints: Object.freeze([
      Object.freeze({ x: 50.5, z: 106.5 }),
      Object.freeze({ x: 63.5, z: 106.5 }),
      Object.freeze({ x: 63.5, z: 117.5 }),
      Object.freeze({ x: 50.5, z: 117.5 }),
    ] as const),
    elevationPoint: Object.freeze({ x: 57, z: 112 }),
  }),
});

const PATROL_RADIUS = 1.25;
const PATROL_ROAD_RADIUS = 2.5;
const PATROL_SPEED_PER_TICK = 0.06;

export function isSortieGeneratorVersion(value: string): value is SortieGeneratorVersion {
  return SUPPORTED_GENERATOR_VERSIONS.some((version) => value === version);
}

export function generateSortie(
  seed: number,
  version: SortieGeneratorVersion = GENERATOR_VERSION,
): GeneratedSortie {
  if (!isSortieGeneratorVersion(version)) {
    throw new RangeError(`Unsupported desert sortie generator version ${String(version)}.`);
  }
  const materials =
    version === EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_FOREST_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === CONVOY_FOREST_FINE_GENERATOR_VERSION ||
    version === CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === CARGO_FOREST_FINE_GENERATOR_VERSION ||
    version === CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION ||
    version === AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION
      ? EXPLOSIVE_FOREST_PALETTE
      : version === EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION ||
          version === EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
          version === OPERATIONS_DESERT_FINE_GENERATOR_VERSION ||
          version === OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
          version === CONVOY_DESERT_FINE_GENERATOR_VERSION ||
          version === CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
          version === CARGO_DESERT_FINE_GENERATOR_VERSION ||
          version === CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
          version === AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION ||
          version === AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
          version === LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION ||
          version === CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION ||
          version === WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION ||
          version === STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION ||
          version === EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION ||
          version === EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
          version === AMMO_DROP_DESERT_FINE_GENERATOR_VERSION ||
          version === COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION ||
          version === FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
          version === STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
          version === RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
          version === RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
          version === DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
          version === LARGE_DESERT_FINE_GENERATOR_VERSION
        ? EXPLOSIVE_DESERT_PALETTE
        : version === BASE_FOREST_FINE_GENERATOR_VERSION ||
            version === BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION
          ? BASE_FOREST_PALETTE
          : version === BASE_DESERT_FINE_GENERATOR_VERSION ||
              version === BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION
            ? BASE_DESERT_PALETTE
            : isForestGenerator(version)
              ? FOREST_MATERIALS
              : isDesertDetailGenerator(version)
                ? DESERT_DETAIL_PALETTE
                : isArcticGenerator(version)
                  ? ARCTIC_PALETTE
                  : MATERIALS;
  return generateSortieInternal(seed, version, materials);
}

function generateSortieInternal(
  seed: number,
  version: SortieGeneratorVersion,
  materials: readonly MaterialDefinition[],
  context?: GenerationContext,
): GeneratedSortie {
  switch (version) {
    case LEGACY_GENERATOR_VERSION:
      return generateLegacySortie(seed);
    case VARIED_GENERATOR_VERSION:
      return generateVariedSortie(seed);
    case PATROL_GENERATOR_VERSION:
    case RIDGE_GENERATOR_VERSION:
      return generatePatrolSortie(seed, version);
    case HALF_RESOLUTION_GENERATOR_VERSION:
      return generateFineSortie(seed, version, 0.5, materials, context);
    case QUARTER_RESOLUTION_GENERATOR_VERSION:
      return generateFineSortie(seed, version, 0.25, materials, context);
    case DETAIL_HALF_GENERATOR_VERSION:
      return generateDetailedFineSortie(
        seed,
        version,
        HALF_RESOLUTION_GENERATOR_VERSION,
        0.5,
        materials,
        context,
      );
    case DETAIL_QUARTER_GENERATOR_VERSION:
      return generateDetailedFineSortie(
        seed,
        version,
        QUARTER_RESOLUTION_GENERATOR_VERSION,
        0.25,
        materials,
        context,
      );
    case AERIAL_FINE_GENERATOR_VERSION:
      return generateAerialSortie(seed, version, DETAIL_HALF_GENERATOR_VERSION, materials, context);
    case AERIAL_EXTRA_FINE_GENERATOR_VERSION:
      return generateAerialSortie(seed, version, DETAIL_QUARTER_GENERATOR_VERSION, materials, context);
    case GROUND_FINE_GENERATOR_VERSION:
      return generateGroundSortie(seed, version, AERIAL_FINE_GENERATOR_VERSION, materials, context);
    case GROUND_EXTRA_FINE_GENERATOR_VERSION:
      return generateGroundSortie(seed, version, AERIAL_EXTRA_FINE_GENERATOR_VERSION, materials, context);
    case STRATEGIC_FINE_GENERATOR_VERSION:
      return generateStrategicSortie(seed, version, GROUND_FINE_GENERATOR_VERSION, materials, context);
    case STRATEGIC_EXTRA_FINE_GENERATOR_VERSION:
      return generateStrategicSortie(seed, version, GROUND_EXTRA_FINE_GENERATOR_VERSION, materials, context);
    case ARMOR_FINE_GENERATOR_VERSION:
      return generateArmorSortie(seed, version, STRATEGIC_FINE_GENERATOR_VERSION, materials, context);
    case ARMOR_EXTRA_FINE_GENERATOR_VERSION:
      return generateArmorSortie(seed, version, STRATEGIC_EXTRA_FINE_GENERATOR_VERSION, materials, context);
    case HOSTILE_FINE_GENERATOR_VERSION:
      return generateHostileSortie(seed, version, ARMOR_FINE_GENERATOR_VERSION, materials, context);
    case HOSTILE_EXTRA_FINE_GENERATOR_VERSION:
      return generateHostileSortie(seed, version, ARMOR_EXTRA_FINE_GENERATOR_VERSION, materials, context);
    case CAMP_FINE_GENERATOR_VERSION:
      return generateCampSortie(seed, version, HOSTILE_FINE_GENERATOR_VERSION, materials, context);
    case CAMP_EXTRA_FINE_GENERATOR_VERSION:
      return generateCampSortie(seed, version, HOSTILE_EXTRA_FINE_GENERATOR_VERSION, materials, context);
    case DESERT_DETAIL_FINE_GENERATOR_VERSION:
      return generateDesertDetailSortie(seed, version, CAMP_FINE_GENERATOR_VERSION, materials);
    case DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION:
      return generateDesertDetailSortie(seed, version, CAMP_EXTRA_FINE_GENERATOR_VERSION, materials);
    case FOREST_FINE_GENERATOR_VERSION:
      return generateForestSortie(seed, version, CAMP_FINE_GENERATOR_VERSION, materials);
    case FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateForestSortie(seed, version, CAMP_EXTRA_FINE_GENERATOR_VERSION, materials);
    case ARCTIC_FINE_GENERATOR_VERSION:
      return generateArcticSortie(seed, version, CAMP_FINE_GENERATOR_VERSION, materials);
    case ARCTIC_EXTRA_FINE_GENERATOR_VERSION:
      return generateArcticSortie(seed, version, CAMP_EXTRA_FINE_GENERATOR_VERSION, materials);
    case EXPANDED_DESERT_FINE_GENERATOR_VERSION:
    case EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION:
      return generateExpandedDesertSortie(seed, version, materials);
    case EXPANDED_FOREST_FINE_GENERATOR_VERSION:
    case EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateExpandedForestSortie(seed, version, materials);
    case WATER_DESERT_FINE_GENERATOR_VERSION:
    case WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION:
      return generateWaterDesertSortie(seed, version, materials);
    case WATER_FOREST_FINE_GENERATOR_VERSION:
    case WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateWaterForestSortie(seed, version, materials);
    case BASE_DESERT_FINE_GENERATOR_VERSION:
    case BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION:
      return generateBaseDesertSortie(seed, version, materials);
    case BASE_FOREST_FINE_GENERATOR_VERSION:
    case BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateBaseForestSortie(seed, version, materials);
    case EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION:
    case EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION:
    case EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION:
    case EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateExplosiveSortie(seed, version, materials);
    case OPERATIONS_DESERT_FINE_GENERATOR_VERSION:
    case OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION:
    case OPERATIONS_FOREST_FINE_GENERATOR_VERSION:
    case OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateOperationsSortie(seed, version, materials);
    case CONVOY_DESERT_FINE_GENERATOR_VERSION:
    case CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION:
    case CONVOY_FOREST_FINE_GENERATOR_VERSION:
    case CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateConvoySortie(seed, version, materials);
    case LARGE_DESERT_FINE_GENERATOR_VERSION:
      return generateLargeDesertSortie(seed, materials);
    case LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION:
      return generateLargeOperationsDesertSortie(seed, materials);
    case CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION:
      return generateCheckpointInfrastructureDesertSortie(seed, materials);
    case WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION:
      return generateWideHoverPadsDesertSortie(seed, materials);
    case STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION:
      return generateStrategicBatteryDesertSortie(seed, materials);
    case EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION:
      return generateExpandedWideHoverPadsDesertSortie(seed, materials);
    case EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION:
      return generateExpandedWideHoverPadsForestSortie(seed, materials);
    case EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION:
      return generateExpandedWideHoverPadsDesertExtraFineSortie(seed, materials);
    case EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateExpandedWideHoverPadsForestExtraFineSortie(seed, materials);
    case AMMO_DROP_DESERT_FINE_GENERATOR_VERSION:
    case COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION:
      return generateAmmoDropDesertFineSortie(seed, materials, version);
    case FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION:
      return generateFieldObjectivesDesertFineSortie(seed, materials);
    case STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION:
      return generateStructureObjectivesDesertFineSortie(seed, materials);
    case RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION:
      return generateRecoveryObjectivesDesertFineSortie(seed, materials);
    case RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION:
      return generateReconObjectivesDesertFineSortie(seed, materials);
    case DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION:
      return generateDefenseObjectivesDesertFineSortie(seed, materials);
    case SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION:
      return generateSceneryFireForestFineSortie(seed, materials);
    case CARGO_DESERT_FINE_GENERATOR_VERSION:
    case CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION:
    case CARGO_FOREST_FINE_GENERATOR_VERSION:
    case CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateCargoSortie(seed, version, materials);
    case AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION:
    case AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION:
    case AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION:
    case AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION:
      return generateAirfieldResponseSortie(seed, version, materials);
  }
}

type AerialGeneratorVersion =
  typeof AERIAL_FINE_GENERATOR_VERSION | typeof AERIAL_EXTRA_FINE_GENERATOR_VERSION;

const AERIAL_PATROL_WAYPOINTS = Object.freeze([
  Object.freeze({ x: 3, z: 3 }),
  Object.freeze({ x: 125, z: 3 }),
  Object.freeze({ x: 125, z: 125 }),
  Object.freeze({ x: 3, z: 125 }),
]);

/** Adds an optional airborne opponent without perturbing published terrain or ground actors. */
function generateAerialSortie(
  seed: number,
  version: AerialGeneratorVersion,
  baseVersion: DetailGeneratorVersion,
  materials: readonly MaterialDefinition[],
  context?: GenerationContext,
): GeneratedSortie {
  const sortie = generateDetailedFineSortie(
    seed,
    baseVersion,
    baseVersion === DETAIL_HALF_GENERATOR_VERSION
      ? HALF_RESOLUTION_GENERATOR_VERSION
      : QUARTER_RESOLUTION_GENERATOR_VERSION,
    baseVersion === DETAIL_HALF_GENERATOR_VERSION ? 0.5 : 0.25,
    materials,
    context,
  );
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Generated aerial sortie requires a seeded base mission.');
  }
  const patrolExtent = context?.worldSize ?? EXPANDED_WORLD_SIZE;
  const aerialPatrolWaypoints =
    context === undefined
      ? AERIAL_PATROL_WAYPOINTS
      : Object.freeze([
          Object.freeze({ x: 3, z: 3 }),
          Object.freeze({ x: patrolExtent - 3, z: 3 }),
          Object.freeze({ x: patrolExtent - 3, z: patrolExtent - 3 }),
          Object.freeze({ x: 3, z: patrolExtent - 3 }),
        ]);
  const initial = aerialPatrolWaypoints[0]!;
  const supportHeight = surfaceHeight(sortie.world, initial.x, initial.z);
  if (supportHeight === undefined) throw new Error('Generated aerial patrol lacks initial terrain support.');
  const radius = 2.25;
  const helicopter: ThreatDefinition = {
    id: 'helicopter-patrol',
    position: { x: initial.x, y: supportHeight + NORMAL_CLEARANCE, z: initial.z },
    radius,
    armor: 90,
    aerial: {
      kind: 'helicopter-patrol',
      waypoints: aerialPatrolWaypoints,
    },
  };
  const suffix = version === AERIAL_FINE_GENERATOR_VERSION ? 'v18' : 'v19';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
    combat: {
      ...sortie.combat,
      threats: [...(sortie.combat.threats ?? []), helicopter],
    },
    landmarks: [
      ...sortie.landmarks,
      {
        id: helicopter.id,
        kind: 'threat',
        position: { ...helicopter.position },
        radius,
      },
    ],
  };
}

type GroundGeneratorVersion =
  typeof GROUND_FINE_GENERATOR_VERSION | typeof GROUND_EXTRA_FINE_GENERATOR_VERSION;
type GroundRole = 'infantry' | 'armored' | 'air-defense' | 'recon';
type GroundSlotId = ThreatId | 'patrol-scout';

interface GroundVariant {
  readonly equipment: GroundEquipmentId;
  readonly armor: number;
  readonly radius: number;
  readonly footprintRadius: number;
  readonly attackProfile?: Exclude<GroundRole, 'recon'>;
  readonly patrolSpeedPerTick: number;
}

interface GroundRosterAssignment {
  readonly slotId: GroundSlotId;
  readonly role: GroundRole;
  readonly variant: GroundVariant;
  readonly mobile: boolean;
}

const GROUND_ROSTER_SALT = 0x47c3_2a19;
const FIXED_GROUND_SLOT_IDS = ['turret-north', 'turret-south', 'turret-watch'] as const;
const MOBILE_GROUND_ROLES = ['armored', 'air-defense', 'recon'] as const;
const GROUND_VARIANTS: Readonly<Record<GroundRole, readonly GroundVariant[]>> = Object.freeze({
  infantry: Object.freeze([
    Object.freeze({
      equipment: 'igla',
      armor: 36,
      radius: 0.55,
      footprintRadius: 0.6,
      attackProfile: 'infantry',
      patrolSpeedPerTick: 0,
    }),
    Object.freeze({
      equipment: 'strela',
      armor: 36,
      radius: 0.55,
      footprintRadius: 0.6,
      attackProfile: 'infantry',
      patrolSpeedPerTick: 0,
    }),
  ]),
  armored: Object.freeze([
    Object.freeze({
      equipment: 'bmp-2',
      armor: 72,
      radius: 1.4,
      footprintRadius: 1.6,
      attackProfile: 'armored',
      patrolSpeedPerTick: 0.05,
    }),
    Object.freeze({
      equipment: 't-72',
      armor: 90,
      radius: 1.6,
      footprintRadius: 1.75,
      attackProfile: 'armored',
      patrolSpeedPerTick: 0.04,
    }),
    Object.freeze({
      equipment: 't-80',
      armor: 90,
      radius: 1.6,
      footprintRadius: 1.75,
      attackProfile: 'armored',
      patrolSpeedPerTick: 0.045,
    }),
  ]),
  'air-defense': Object.freeze([
    Object.freeze({
      equipment: 'zsu-23-4',
      armor: 60,
      radius: 1.45,
      footprintRadius: 1.65,
      attackProfile: 'air-defense',
      patrolSpeedPerTick: 0.05,
    }),
    Object.freeze({
      equipment: '2k22-tunguska-m',
      armor: 60,
      radius: 1.45,
      footprintRadius: 1.65,
      attackProfile: 'air-defense',
      patrolSpeedPerTick: 0.045,
    }),
  ]),
  recon: Object.freeze([
    Object.freeze({
      equipment: 'uaz-469',
      armor: 45,
      radius: 1,
      footprintRadius: 1.25,
      patrolSpeedPerTick: 0.075,
    }),
    Object.freeze({
      equipment: 'btr-80',
      armor: 45,
      radius: 1.15,
      footprintRadius: 1.25,
      patrolSpeedPerTick: 0.065,
    }),
  ]),
});

/** Re-rosters prepared ground slots without changing the published world or mission objectives. */
function generateGroundSortie(
  seed: number,
  version: GroundGeneratorVersion,
  baseVersion: AerialGeneratorVersion,
  materials: readonly MaterialDefinition[],
  context?: GenerationContext,
): GeneratedSortie {
  const sortie = generateSortieInternal(seed, baseVersion, materials, context);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Generated ground sortie requires a seeded base mission.');
  }
  const assignments = createGroundRoster(seed);
  const assignmentBySlot = new Map(assignments.map((assignment) => [assignment.slotId, assignment]));
  const threats = (sortie.combat.threats ?? []).map((threat): ThreatDefinition => {
    const assignment = assignmentBySlot.get(threat.id as GroundSlotId);
    if (assignment === undefined) return threat;
    let patrolWaypoints: GroundPatrolDefinition['waypoints'] | undefined;
    if (assignment.mobile) {
      if (threat.patrol === undefined) {
        throw new Error(`Generated mobile ground slot ${threat.id} lacks a patrol route.`);
      }
      patrolWaypoints = insetPatrolWaypoints(threat.patrol.waypoints);
    }
    const initial = patrolWaypoints?.[0] ?? threat.position;
    const supportHeight = surfaceHeight(sortie.world, initial.x, initial.z);
    if (supportHeight === undefined) throw new Error(`Generated ground slot ${threat.id} lacks support.`);
    return {
      id: threat.id,
      position: {
        x: initial.x,
        y: supportHeight + assignment.variant.radius,
        z: initial.z,
      },
      radius: assignment.variant.radius,
      armor: assignment.variant.armor,
      ...(assignment.variant.attackProfile === undefined
        ? {}
        : { attackProfile: assignment.variant.attackProfile }),
      groundFootprintRadius: assignment.variant.footprintRadius,
      ...(patrolWaypoints === undefined
        ? {}
        : {
            patrol: {
              kind: 'scout-loop' as const,
              waypoints: patrolWaypoints,
              speedPerTick: assignment.variant.patrolSpeedPerTick,
            },
          }),
    };
  });
  if (assignments.some(({ slotId }) => !threats.some(({ id }) => id === slotId))) {
    throw new Error('Generated ground sortie is missing a prepared threat slot.');
  }
  const equipment = Object.freeze(
    Object.fromEntries(assignments.map(({ slotId, variant }) => [slotId, variant.equipment])) as Record<
      GroundSlotId,
      GroundEquipmentId
    >,
  );
  const threatById = new Map(threats.map((threat) => [threat.id, threat]));
  const suffix = version === GROUND_FINE_GENERATOR_VERSION ? 'v110' : 'v111';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
    combat: { ...sortie.combat, threats },
    landmarks: sortie.landmarks.map((landmark) => {
      const threat = threatById.get(landmark.id);
      return threat && assignmentBySlot.has(landmark.id as GroundSlotId)
        ? { ...landmark, position: { ...threat.position }, radius: threat.radius }
        : landmark;
    }),
    equipment,
  };
}

/** Insets the published road centerline enough for square miniature footprints at its outer corners. */
function insetPatrolWaypoints(
  waypoints: GroundPatrolDefinition['waypoints'],
): GroundPatrolDefinition['waypoints'] {
  const minimumX = Math.min(...waypoints.map(({ x }) => x));
  const maximumX = Math.max(...waypoints.map(({ x }) => x));
  const minimumZ = Math.min(...waypoints.map(({ z }) => z));
  const maximumZ = Math.max(...waypoints.map(({ z }) => z));
  const inset = 0.5;
  return waypoints.map(({ x, z }) => ({
    x: x === minimumX ? x + inset : x === maximumX ? x - inset : x,
    z: z === minimumZ ? z + inset : z === maximumZ ? z - inset : z,
  }));
}

function createGroundRoster(seed: number): readonly GroundRosterAssignment[] {
  const random = new SeededRandom((seed ^ GROUND_ROSTER_SALT) >>> 0);
  const variants = Object.fromEntries(
    (['infantry', 'armored', 'air-defense', 'recon'] as const).map((role) => {
      const choices = GROUND_VARIANTS[role];
      return [role, choices[random.integer(0, choices.length - 1)]!];
    }),
  ) as Record<GroundRole, GroundVariant>;
  const mobileRole = MOBILE_GROUND_ROLES[random.integer(0, MOBILE_GROUND_ROLES.length - 1)]!;
  const fixedRoles: GroundRole[] = ['infantry', ...MOBILE_GROUND_ROLES.filter((role) => role !== mobileRole)];
  for (let index = fixedRoles.length - 1; index > 0; index -= 1) {
    const other = random.integer(0, index);
    [fixedRoles[index], fixedRoles[other]] = [fixedRoles[other]!, fixedRoles[index]!];
  }
  return [
    ...FIXED_GROUND_SLOT_IDS.map((slotId, index) => {
      const role = fixedRoles[index]!;
      return { slotId, role, variant: variants[role], mobile: false } as const;
    }),
    { slotId: 'patrol-scout', role: mobileRole, variant: variants[mobileRole], mobile: true },
  ];
}

type StrategicGeneratorVersion =
  typeof STRATEGIC_FINE_GENERATOR_VERSION | typeof STRATEGIC_EXTRA_FINE_GENERATOR_VERSION;
type StrategicRole = 'infantry' | 'strategic-defense' | 'launcher' | 'road';

interface StrategicVariant {
  readonly equipment: GroundEquipmentId;
  readonly armor: number;
  readonly radius: number;
  readonly footprintRadius: number;
  readonly attackProfile?: ThreatDefinition['attackProfile'];
  readonly patrolSpeedPerTick: number;
}

interface StrategicAssignment {
  readonly slotId: GroundSlotId;
  readonly role: StrategicRole;
  readonly variant: StrategicVariant;
  readonly mobile: boolean;
}

const STRATEGIC_FAMILY_SALT = 0x51a7_e91c;
const STRATEGIC_ROSTER_SALT = 0x2d44_c30b;
const STRATEGIC_DEFENSE_VARIANTS: readonly StrategicVariant[] = Object.freeze([
  Object.freeze({
    equipment: '9k33-osa',
    armor: 64,
    radius: 1.45,
    footprintRadius: 1.6,
    attackProfile: 'strategic-defense',
    patrolSpeedPerTick: 0,
  }),
  Object.freeze({
    equipment: '9k37-buk',
    armor: 70,
    radius: 1.55,
    footprintRadius: 1.7,
    attackProfile: 'strategic-defense',
    patrolSpeedPerTick: 0,
  }),
  Object.freeze({
    equipment: 's-300ps',
    armor: 75,
    radius: 1.65,
    footprintRadius: 1.75,
    attackProfile: 'strategic-defense',
    patrolSpeedPerTick: 0,
  }),
]);
const STRATEGIC_LAUNCHER_VARIANTS: readonly StrategicVariant[] = Object.freeze([
  Object.freeze({
    equipment: 'scud-b',
    armor: 80,
    radius: 1.65,
    footprintRadius: 1.75,
    attackProfile: 'passive',
    patrolSpeedPerTick: 0,
  }),
  Object.freeze({
    equipment: 'bm-21-grad',
    armor: 65,
    radius: 1.45,
    footprintRadius: 1.65,
    attackProfile: 'passive',
    patrolSpeedPerTick: 0,
  }),
]);

/** Adds a balanced optional strategic family without changing either published ground generator. */
function generateStrategicSortie(
  seed: number,
  version: StrategicGeneratorVersion,
  baseVersion: GroundGeneratorVersion,
  materials: readonly MaterialDefinition[],
  context?: GenerationContext,
): GeneratedSortie {
  const sortie = generateSortieInternal(seed, baseVersion, materials, context);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Generated strategic sortie requires a seeded base mission.');
  }
  const suffix = version === STRATEGIC_FINE_GENERATOR_VERSION ? 'v112' : 'v113';
  const missionIdentity = {
    ...sortie.mission,
    id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
    source: { ...sortie.mission.source, generatorVersion: version },
  };
  const familyRandom = new SeededRandom((seed ^ STRATEGIC_FAMILY_SALT) >>> 0);
  if (!familyRandom.boolean()) return { ...sortie, mission: missionIdentity };

  const assignments = createStrategicRoster(seed);
  const assignmentBySlot = new Map(assignments.map((assignment) => [assignment.slotId, assignment]));
  const threats = (sortie.combat.threats ?? []).map((threat): ThreatDefinition => {
    const assignment = assignmentBySlot.get(threat.id as GroundSlotId);
    if (assignment === undefined) return threat;
    if (assignment.mobile && threat.patrol === undefined) {
      throw new Error(`Generated strategic road slot ${threat.id} lacks a patrol route.`);
    }
    const supportHeight = surfaceHeight(sortie.world, threat.position.x, threat.position.z);
    if (supportHeight === undefined) throw new Error(`Generated strategic slot ${threat.id} lacks support.`);
    return {
      id: threat.id,
      position: {
        x: threat.position.x,
        y: supportHeight + assignment.variant.radius,
        z: threat.position.z,
      },
      radius: assignment.variant.radius,
      armor: assignment.variant.armor,
      ...(assignment.variant.attackProfile === undefined
        ? {}
        : { attackProfile: assignment.variant.attackProfile }),
      groundFootprintRadius: assignment.variant.footprintRadius,
      ...(assignment.mobile
        ? {
            patrol: {
              kind: 'scout-loop' as const,
              waypoints: threat.patrol!.waypoints.map(({ x, z }) => ({ x, z })),
              speedPerTick: assignment.variant.patrolSpeedPerTick,
            },
          }
        : {}),
    };
  });
  const requiredTargetIds = assignments
    .filter(({ role }) => role === 'strategic-defense' || role === 'launcher')
    .map(({ slotId }) => slotId);
  if (requiredTargetIds.length !== 2)
    throw new Error('Generated strategic sortie requires two fixed targets.');
  const equipment = Object.freeze(
    Object.fromEntries(assignments.map(({ slotId, variant }) => [slotId, variant.equipment])) as Record<
      GroundSlotId,
      GroundEquipmentId
    >,
  );
  const threatById = new Map(threats.map((threat) => [threat.id, threat]));
  return {
    ...sortie,
    mission: {
      ...missionIdentity,
      objectives: missionIdentity.objectives.map((objective) =>
        objective.type === 'destroy'
          ? { ...objective, targetIds: requiredTargetIds, requiredCount: 2 }
          : objective,
      ) as MissionDefinition['objectives'],
    },
    combat: { ...sortie.combat, threats },
    landmarks: sortie.landmarks.map((landmark) => {
      const threat = threatById.get(landmark.id);
      return threat && assignmentBySlot.has(landmark.id as GroundSlotId)
        ? { ...landmark, position: { ...threat.position }, radius: threat.radius }
        : landmark;
    }),
    equipment,
  };
}

const EQUIPMENT_PROTECTION: Readonly<Record<GroundEquipmentId, ThreatProtectionClass>> = Object.freeze({
  'uaz-469': 'unarmored',
  'btr-80': 'light',
  igla: 'unarmored',
  strela: 'unarmored',
  'mortar-team': 'unarmored',
  'bmp-2': 'light',
  't-72': 'heavy',
  't-80': 'heavy',
  'zsu-23-4': 'light',
  '2k22-tunguska-m': 'light',
  '9k33-osa': 'light',
  '9k37-buk': 'light',
  's-300ps': 'light',
  'scud-b': 'light',
  'bm-21-grad': 'light',
});

type ArmorGeneratorVersion = typeof ARMOR_FINE_GENERATOR_VERSION | typeof ARMOR_EXTRA_FINE_GENERATOR_VERSION;

/** Assign protection to the existing deterministic roster without changing terrain, placements or random draws. */
function generateArmorSortie(
  seed: number,
  version: ArmorGeneratorVersion,
  baseVersion: StrategicGeneratorVersion,
  materials: readonly MaterialDefinition[],
  context?: GenerationContext,
): GeneratedSortie {
  const sortie = generateSortieInternal(seed, baseVersion, materials, context);
  if (sortie.mission.source.type !== 'seeded')
    throw new Error('Armor sortie requires a seeded base mission.');
  const suffix = version === ARMOR_FINE_GENERATOR_VERSION ? 'v114' : 'v115';
  const threats = (sortie.combat.threats ?? []).map((threat): ThreatDefinition => {
    if (threat.aerial) return { ...threat, protectionClass: 'aircraft' };
    const equipment = sortie.equipment?.[threat.id];
    if (!equipment) throw new Error(`Missing equipment for armor threat ${threat.id}.`);
    return { ...threat, protectionClass: EQUIPMENT_PROTECTION[equipment] };
  });
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
    combat: { ...sortie.combat, threats },
  };
}

const EQUIPMENT_HOSTILE_WEAPON: Readonly<Record<GroundEquipmentId, HostileWeaponKind | null>> = Object.freeze(
  {
    'uaz-469': 'machine-gun',
    'btr-80': 'machine-gun',
    igla: 'manpad',
    strela: 'manpad',
    'mortar-team': 'mortar',
    'bmp-2': 'autocannon',
    't-72': 'tank-shell',
    't-80': 'tank-shell',
    'zsu-23-4': 'autocannon',
    '2k22-tunguska-m': 'autocannon',
    '9k33-osa': 'sam',
    '9k37-buk': 'sam',
    's-300ps': 'sam',
    'scud-b': null,
    'bm-21-grad': null,
  },
);
const MORTAR_ROSTER_SALT = 0xc652_b657;
type HostileGeneratorVersion =
  typeof HOSTILE_FINE_GENERATOR_VERSION | typeof HOSTILE_EXTRA_FINE_GENERATOR_VERSION;

/** Assign distinct hostile loadouts, occasionally replacing the prepared infantry slot with a mortar team. */
function generateHostileSortie(
  seed: number,
  version: HostileGeneratorVersion,
  baseVersion: ArmorGeneratorVersion,
  materials: readonly MaterialDefinition[],
  context?: GenerationContext,
): GeneratedSortie {
  const sortie = generateSortieInternal(seed, baseVersion, materials, context);
  if (sortie.mission.source.type !== 'seeded')
    throw new Error('Hostile sortie requires a seeded base mission.');
  const suffix = version === HOSTILE_FINE_GENERATOR_VERSION ? 'v116' : 'v117';
  const equipment = { ...sortie.equipment };
  const mortarRandom = new SeededRandom((seed ^ MORTAR_ROSTER_SALT) >>> 0);
  if (mortarRandom.integer(0, 3) === 0) {
    const infantrySlot = Object.keys(equipment).find(
      (id) => equipment[id] === 'igla' || equipment[id] === 'strela',
    );
    if (!infantrySlot) throw new Error('Hostile sortie lacks a prepared infantry slot.');
    equipment[infantrySlot] = 'mortar-team';
  }
  const threats = (sortie.combat.threats ?? []).map((threat): ThreatDefinition => {
    if (threat.aerial) return { ...threat, hostileWeapon: 'air-to-air-missile' };
    const item = equipment[threat.id];
    if (!item) throw new Error(`Missing equipment for hostile threat ${threat.id}.`);
    const hostileWeapon = EQUIPMENT_HOSTILE_WEAPON[item];
    return hostileWeapon === null ? threat : { ...threat, hostileWeapon };
  });
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
    combat: { ...sortie.combat, threats },
    equipment: Object.freeze(equipment),
  };
}

type CampGeneratorVersion = typeof CAMP_FINE_GENERATOR_VERSION | typeof CAMP_EXTRA_FINE_GENERATOR_VERSION;

/** Rebuild the existing hostile sortie's installations without changing its mission or combat layout. */
function generateCampSortie(
  seed: number,
  version: CampGeneratorVersion,
  baseVersion: HostileGeneratorVersion,
  materials: readonly MaterialDefinition[],
  context?: GenerationContext,
): GeneratedSortie {
  const sortie = rebuildMilitaryInstallations(generateSortieInternal(seed, baseVersion, materials, context));
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Military camp sortie requires a seeded base mission.');
  }
  const suffix = version === CAMP_FINE_GENERATOR_VERSION ? 'v118' : 'v119';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

type DesertDetailGeneratorVersion =
  typeof DESERT_DETAIL_FINE_GENERATOR_VERSION | typeof DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION;

/** Adds sparse natural detail only after the complete camp and encounter layout is finalized. */
function generateDesertDetailSortie(
  seed: number,
  version: DesertDetailGeneratorVersion,
  baseVersion: CampGeneratorVersion,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const sortie = decorateDesert(generateSortieInternal(seed, baseVersion, materials));
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Desert detail sortie requires a seeded base mission.');
  }
  const suffix = version === DESERT_DETAIL_FINE_GENERATOR_VERSION ? 'v120' : 'v121';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

function isDesertDetailGenerator(version: SortieGeneratorVersion): boolean {
  return (
    version === DESERT_DETAIL_FINE_GENERATOR_VERSION ||
    version === DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPANDED_DESERT_FINE_GENERATOR_VERSION ||
    version === EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === WATER_DESERT_FINE_GENERATOR_VERSION ||
    version === WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === BASE_DESERT_FINE_GENERATOR_VERSION ||
    version === BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_DESERT_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === CONVOY_DESERT_FINE_GENERATOR_VERSION ||
    version === CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION
  );
}

type ForestGeneratorVersion =
  | typeof FOREST_FINE_GENERATOR_VERSION
  | typeof FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof EXPANDED_FOREST_FINE_GENERATOR_VERSION
  | typeof EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof WATER_FOREST_FINE_GENERATOR_VERSION
  | typeof WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof BASE_FOREST_FINE_GENERATOR_VERSION
  | typeof BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION
  | typeof EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof OPERATIONS_FOREST_FINE_GENERATOR_VERSION
  | typeof OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof CONVOY_FOREST_FINE_GENERATOR_VERSION
  | typeof CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof CARGO_FOREST_FINE_GENERATOR_VERSION
  | typeof CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION
  | typeof AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION
  | typeof EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION;

type ExpandedGeneratorVersion =
  | typeof EXPANDED_DESERT_FINE_GENERATOR_VERSION
  | typeof EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof EXPANDED_FOREST_FINE_GENERATOR_VERSION
  | typeof EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof WATER_DESERT_FINE_GENERATOR_VERSION
  | typeof WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof WATER_FOREST_FINE_GENERATOR_VERSION
  | typeof WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof BASE_DESERT_FINE_GENERATOR_VERSION
  | typeof BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof BASE_FOREST_FINE_GENERATOR_VERSION
  | typeof BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION
  | typeof EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION
  | typeof EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof OPERATIONS_DESERT_FINE_GENERATOR_VERSION
  | typeof OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof OPERATIONS_FOREST_FINE_GENERATOR_VERSION
  | typeof OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof CONVOY_DESERT_FINE_GENERATOR_VERSION
  | typeof CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof CONVOY_FOREST_FINE_GENERATOR_VERSION
  | typeof CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof LARGE_DESERT_FINE_GENERATOR_VERSION
  | typeof CARGO_DESERT_FINE_GENERATOR_VERSION
  | typeof CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof CARGO_FOREST_FINE_GENERATOR_VERSION
  | typeof CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION
  | typeof AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION
  | typeof AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION
  | typeof CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION
  | typeof WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION
  | typeof STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION
  | typeof EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION
  | typeof EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION
  | typeof EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION
  | typeof AMMO_DROP_DESERT_FINE_GENERATOR_VERSION
  | typeof SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION
  | typeof COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION
  | typeof FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION
  | typeof STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION
  | typeof RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION
  | typeof RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION
  | typeof DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;

export function isExpandedGenerator(version: SortieGeneratorVersion): version is ExpandedGeneratorVersion {
  return (
    version === EXPANDED_DESERT_FINE_GENERATOR_VERSION ||
    version === EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPANDED_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === WATER_DESERT_FINE_GENERATOR_VERSION ||
    version === WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === WATER_FOREST_FINE_GENERATOR_VERSION ||
    version === WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === BASE_DESERT_FINE_GENERATOR_VERSION ||
    version === BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === BASE_FOREST_FINE_GENERATOR_VERSION ||
    version === BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_DESERT_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_FOREST_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === CONVOY_DESERT_FINE_GENERATOR_VERSION ||
    version === CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === CONVOY_FOREST_FINE_GENERATOR_VERSION ||
    version === CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === LARGE_DESERT_FINE_GENERATOR_VERSION ||
    version === CARGO_DESERT_FINE_GENERATOR_VERSION ||
    version === CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === CARGO_FOREST_FINE_GENERATOR_VERSION ||
    version === CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION ||
    version === CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION ||
    version === WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION ||
    version === STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION ||
    version === EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION ||
    version === EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === AMMO_DROP_DESERT_FINE_GENERATOR_VERSION ||
    version === SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION ||
    version === COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION ||
    version === FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
    version === STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
    version === RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
    version === RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
    version === DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION ||
    isAirfieldResponseGenerator(version)
  );
}

/** Identifies the explicit 512-unit performance experiment. */
export function isLargeBattlefieldGenerator(
  version: SortieGeneratorVersion,
): version is typeof LARGE_DESERT_FINE_GENERATOR_VERSION {
  return version === LARGE_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the exact playable Large operations profile without widening the 1.48 experiment. */
export function isLargeOperationsGenerator(
  version: SortieGeneratorVersion,
): version is typeof LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION {
  return version === LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the exact Large checkpoint infrastructure profile. */
export function isCheckpointInfrastructureGenerator(
  version: SortieGeneratorVersion,
): version is typeof CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION {
  return version === CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the exact Large wide pickup pad profile. */
export function isWideHoverPadsGenerator(
  version: SortieGeneratorVersion,
): version is typeof WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION {
  return version === WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the exact Large strategic battery profile. */
export function isStrategicBatteryGenerator(
  version: SortieGeneratorVersion,
): version is typeof STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION {
  return version === STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the exact 256-unit Desert/Fine wide pickup pad profile. */
export function isExpandedWideHoverPadsGenerator(
  version: SortieGeneratorVersion,
): version is typeof EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION {
  return version === EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the exact Expanded Desert/Fine recurring ammunition-drop profile. */
export function isAmmoDropGenerator(
  version: SortieGeneratorVersion,
): version is typeof AMMO_DROP_DESERT_FINE_GENERATOR_VERSION {
  return version === AMMO_DROP_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the Expanded Desert/Fine profile with countermeasures and parachute ammunition. */
export function isCountermeasuresGenerator(
  version: SortieGeneratorVersion,
): version is typeof COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION {
  return version === COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the Expanded Desert/Fine profile with an exact generated field assignment. */
export function isFieldObjectivesGenerator(
  version: SortieGeneratorVersion,
): version is typeof FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION {
  return version === FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the Expanded Desert/Fine profile with exact actor or structure assignments. */
export function isStructureObjectivesGenerator(
  version: SortieGeneratorVersion,
): version is typeof STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION {
  return version === STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the Expanded Desert/Fine profile with a named personnel or equipment recovery. */
export function isRecoveryObjectivesGenerator(
  version: SortieGeneratorVersion,
): version is typeof RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION {
  return version === RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the Expanded Desert/Fine profile with photo or area reconnaissance. */
export function isReconObjectivesGenerator(
  version: SortieGeneratorVersion,
): version is typeof RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION {
  return version === RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the Expanded Desert/Fine profile with timed allied-target defense. */
export function isDefenseObjectivesGenerator(
  version: SortieGeneratorVersion,
): version is typeof DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION {
  return version === DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
}

/** Identifies the exact Expanded Forest/Fine damage-triggered scenery-fire profile. */
export function isSceneryFireGenerator(
  version: SortieGeneratorVersion,
): version is typeof SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION {
  return version === SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION;
}

/** Identifies the exact 256-unit Forest/Fine wide pickup pad profile. */
export function isExpandedForestWideHoverPadsGenerator(
  version: SortieGeneratorVersion,
): version is typeof EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION {
  return version === EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION;
}

/** Identifies the exact 256-unit Desert/Extra Fine wide pickup pad profile. */
export function isExpandedDesertExtraFineWideHoverPadsGenerator(
  version: SortieGeneratorVersion,
): version is typeof EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION {
  return version === EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION;
}

/** Identifies the exact 256-unit Forest/Extra Fine wide pickup pad profile. */
export function isExpandedForestExtraFineWideHoverPadsGenerator(
  version: SortieGeneratorVersion,
): version is typeof EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION {
  return version === EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION;
}

/** Identifies the opt-in forest generator family without changing historical defaults. */
export function isForestGenerator(version: SortieGeneratorVersion): version is ForestGeneratorVersion {
  return (
    version === FOREST_FINE_GENERATOR_VERSION ||
    version === FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPANDED_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === WATER_FOREST_FINE_GENERATOR_VERSION ||
    version === WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === BASE_FOREST_FINE_GENERATOR_VERSION ||
    version === BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_FOREST_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === CONVOY_FOREST_FINE_GENERATOR_VERSION ||
    version === CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === CARGO_FOREST_FINE_GENERATOR_VERSION ||
    version === CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION ||
    version === AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION ||
    version === SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION
  );
}

/** Identifies convoy profiles which carry one finite recoverable supply cache. */
export function isCargoGenerator(version: SortieGeneratorVersion): version is CargoGeneratorVersion {
  return (
    version === CARGO_DESERT_FINE_GENERATOR_VERSION ||
    version === CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === CARGO_FOREST_FINE_GENERATOR_VERSION ||
    version === CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION
  );
}

type AirfieldResponseGeneratorVersion =
  | typeof AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION
  | typeof AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION
  | typeof AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION;

/** Identifies exact profiles which may stage the optional helicopter at its defended airfield. */
export function isAirfieldResponseGenerator(
  version: SortieGeneratorVersion,
): version is AirfieldResponseGeneratorVersion {
  return (
    version === AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION ||
    version === AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION ||
    version === AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION
  );
}

/** Recolors the exact camp base, then adds bounded authoritative woodland. */
function generateForestSortie(
  seed: number,
  version: ForestGeneratorVersion,
  baseVersion: CampGeneratorVersion,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const sortie = decorateForest(generateSortieInternal(seed, baseVersion, materials));
  if (sortie.mission.source.type !== 'seeded')
    throw new Error('Forest sortie requires a seeded base mission.');
  const suffix = version === FOREST_FINE_GENERATOR_VERSION ? 'v122' : 'v123';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `forest-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

type ArcticGeneratorVersion =
  typeof ARCTIC_FINE_GENERATOR_VERSION | typeof ARCTIC_EXTRA_FINE_GENERATOR_VERSION;

/** Identifies the compact Arctic tundra profiles. */
export function isArcticGenerator(version: SortieGeneratorVersion): version is ArcticGeneratorVersion {
  return version === ARCTIC_FINE_GENERATOR_VERSION || version === ARCTIC_EXTRA_FINE_GENERATOR_VERSION;
}

/** Uses the camp's natural surface layer for snow and leaves exposed rock and authored routes in place. */
function generateArcticSortie(
  seed: number,
  version: ArcticGeneratorVersion,
  baseVersion: CampGeneratorVersion,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const sortie = addArcticConifers(generateSortieInternal(seed, baseVersion, materials));
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Arctic sortie requires a seeded base mission.');
  }
  const suffix = version === ARCTIC_FINE_GENERATOR_VERSION ? 'v173' : 'v174';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `arctic-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      biome: 'arctic',
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

function generateExpandedDesertSortie(
  seed: number,
  version:
    typeof EXPANDED_DESERT_FINE_GENERATOR_VERSION | typeof EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const baseVersion =
    version === EXPANDED_DESERT_FINE_GENERATOR_VERSION
      ? CAMP_FINE_GENERATOR_VERSION
      : CAMP_EXTRA_FINE_GENERATOR_VERSION;
  const sortie = decorateDesert(generateSortieInternal(seed, baseVersion, materials, { expanded: true }));
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Expanded desert sortie requires a seeded base mission.');
  }
  const suffix = version === EXPANDED_DESERT_FINE_GENERATOR_VERSION ? 'v124' : 'v125';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

function generateExpandedForestSortie(
  seed: number,
  version:
    typeof EXPANDED_FOREST_FINE_GENERATOR_VERSION | typeof EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const baseVersion =
    version === EXPANDED_FOREST_FINE_GENERATOR_VERSION
      ? CAMP_FINE_GENERATOR_VERSION
      : CAMP_EXTRA_FINE_GENERATOR_VERSION;
  const sortie = decorateForest(generateSortieInternal(seed, baseVersion, materials, { expanded: true }));
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Expanded forest sortie requires a seeded base mission.');
  }
  const suffix = version === EXPANDED_FOREST_FINE_GENERATOR_VERSION ? 'v126' : 'v127';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `forest-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

function generateWaterDesertSortie(
  seed: number,
  version: typeof WATER_DESERT_FINE_GENERATOR_VERSION | typeof WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const baseVersion =
    version === WATER_DESERT_FINE_GENERATOR_VERSION
      ? CAMP_FINE_GENERATOR_VERSION
      : CAMP_EXTRA_FINE_GENERATOR_VERSION;
  const sortie = decorateDesert(
    addExpandedHydrology(generateSortieInternal(seed, baseVersion, materials, { expanded: true })),
  );
  if (sortie.mission.source.type !== 'seeded')
    throw new Error('Water desert sortie requires a seeded base mission.');
  const suffix = version === WATER_DESERT_FINE_GENERATOR_VERSION ? 'v128' : 'v129';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

function generateWaterForestSortie(
  seed: number,
  version: typeof WATER_FOREST_FINE_GENERATOR_VERSION | typeof WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const baseVersion =
    version === WATER_FOREST_FINE_GENERATOR_VERSION
      ? CAMP_FINE_GENERATOR_VERSION
      : CAMP_EXTRA_FINE_GENERATOR_VERSION;
  const sortie = decorateForest(
    addExpandedHydrology(generateSortieInternal(seed, baseVersion, materials, { expanded: true })),
  );
  if (sortie.mission.source.type !== 'seeded')
    throw new Error('Water forest sortie requires a seeded base mission.');
  const suffix = version === WATER_FOREST_FINE_GENERATOR_VERSION ? 'v130' : 'v131';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `forest-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

function generateBaseDesertSortie(
  seed: number,
  version: typeof BASE_DESERT_FINE_GENERATOR_VERSION | typeof BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const baseVersion =
    version === BASE_DESERT_FINE_GENERATOR_VERSION
      ? CAMP_FINE_GENERATOR_VERSION
      : CAMP_EXTRA_FINE_GENERATOR_VERSION;
  const sortie = decorateDesert(
    addMilitaryInstallations(
      addExpandedHydrology(generateSortieInternal(seed, baseVersion, materials, { expanded: true })),
    ),
  );
  if (sortie.mission.source.type !== 'seeded')
    throw new Error('Military-base desert sortie requires a seeded base mission.');
  const suffix = version === BASE_DESERT_FINE_GENERATOR_VERSION ? 'v132' : 'v133';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

function generateBaseForestSortie(
  seed: number,
  version: typeof BASE_FOREST_FINE_GENERATOR_VERSION | typeof BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const baseVersion =
    version === BASE_FOREST_FINE_GENERATOR_VERSION
      ? CAMP_FINE_GENERATOR_VERSION
      : CAMP_EXTRA_FINE_GENERATOR_VERSION;
  const sortie = decorateForest(
    addMilitaryInstallations(
      addExpandedHydrology(generateSortieInternal(seed, baseVersion, materials, { expanded: true })),
    ),
  );
  if (sortie.mission.source.type !== 'seeded')
    throw new Error('Military-base forest sortie requires a seeded base mission.');
  const suffix = version === BASE_FOREST_FINE_GENERATOR_VERSION ? 'v134' : 'v135';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `forest-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

type ExplosiveGeneratorVersion =
  | typeof EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION
  | typeof EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION
  | typeof EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION;

function generateExplosiveSortie(
  seed: number,
  version: ExplosiveGeneratorVersion,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const baseVersion =
    version === EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION
      ? BASE_DESERT_FINE_GENERATOR_VERSION
      : version === EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION
        : version === EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION
          ? BASE_FOREST_FINE_GENERATOR_VERSION
          : BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const sortie = addExplosiveInstallations(generateSortieInternal(seed, baseVersion, materials));
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Explosive installation sortie requires a seeded base mission.');
  }
  const forest =
    version === EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const suffix =
    version === EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION
      ? 'v136'
      : version === EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? 'v137'
        : version === EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION
          ? 'v138'
          : 'v139';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `${forest ? 'forest' : 'desert'}-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

type OperationsGeneratorVersion =
  | typeof OPERATIONS_DESERT_FINE_GENERATOR_VERSION
  | typeof OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof OPERATIONS_FOREST_FINE_GENERATOR_VERSION
  | typeof OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION;

type ConvoyGeneratorVersion =
  | typeof CONVOY_DESERT_FINE_GENERATOR_VERSION
  | typeof CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof CONVOY_FOREST_FINE_GENERATOR_VERSION
  | typeof CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION;

type CargoGeneratorVersion =
  | typeof CARGO_DESERT_FINE_GENERATOR_VERSION
  | typeof CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION
  | typeof CARGO_FOREST_FINE_GENERATOR_VERSION
  | typeof CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION;

function buildConvoySortie(
  seed: number,
  version: ConvoyGeneratorVersion,
  materials: readonly MaterialDefinition[],
): { readonly sortie: GeneratedSortie; readonly roads: CapturedRoadNetwork } {
  const baseVersion =
    version === CONVOY_DESERT_FINE_GENERATOR_VERSION
      ? BASE_DESERT_FINE_GENERATOR_VERSION
      : version === CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION
        : version === CONVOY_FOREST_FINE_GENERATOR_VERSION
          ? BASE_FOREST_FINE_GENERATOR_VERSION
          : BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const base = generateSortieInternal(seed, baseVersion, materials);
  const roads = captureRoadNetwork(base);
  const operationSortie = addInstallationOperations(base);
  const finalized = addExplosiveInstallations(
    operationSortie,
    installationOperationProtectedFootprints(operationSortie),
  );
  const sortie = addRoadConvoy(finalized, roads);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Road-convoy sortie requires a seeded base mission.');
  }
  const forest =
    version === CONVOY_FOREST_FINE_GENERATOR_VERSION ||
    version === CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const suffix =
    version === CONVOY_DESERT_FINE_GENERATOR_VERSION
      ? 'v144'
      : version === CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? 'v145'
        : version === CONVOY_FOREST_FINE_GENERATOR_VERSION
          ? 'v146'
          : 'v147';
  return {
    roads,
    sortie: {
      ...sortie,
      mission: {
        ...sortie.mission,
        id: `${forest ? 'forest' : 'desert'}-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
        source: { ...sortie.mission.source, generatorVersion: version },
      },
    },
  };
}

function generateConvoySortie(
  seed: number,
  version: ConvoyGeneratorVersion,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  return buildConvoySortie(seed, version, materials).sortie;
}

function buildCargoSortie(
  seed: number,
  version: CargoGeneratorVersion,
  materials: readonly MaterialDefinition[],
): { readonly sortie: GeneratedSortie; readonly roads: CapturedRoadNetwork } {
  const convoyVersion =
    version === CARGO_DESERT_FINE_GENERATOR_VERSION
      ? CONVOY_DESERT_FINE_GENERATOR_VERSION
      : version === CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION
        : version === CARGO_FOREST_FINE_GENERATOR_VERSION
          ? CONVOY_FOREST_FINE_GENERATOR_VERSION
          : CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const { sortie: convoy, roads } = buildConvoySortie(seed, convoyVersion, materials);
  const sortie = addConvoyCargo(convoy);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Convoy-cargo sortie requires a seeded base mission.');
  }
  const forest =
    version === CARGO_FOREST_FINE_GENERATOR_VERSION || version === CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const suffix =
    version === CARGO_DESERT_FINE_GENERATOR_VERSION
      ? 'v149'
      : version === CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? 'v150'
        : version === CARGO_FOREST_FINE_GENERATOR_VERSION
          ? 'v151'
          : 'v152';
  return {
    roads,
    sortie: {
      ...sortie,
      mission: {
        ...sortie.mission,
        id: `${forest ? 'forest' : 'desert'}-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
        source: { ...sortie.mission.source, generatorVersion: version },
      },
    },
  };
}

function generateCargoSortie(
  seed: number,
  version: CargoGeneratorVersion,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  return buildCargoSortie(seed, version, materials).sortie;
}

function buildAirfieldResponseSortie(
  seed: number,
  version: AirfieldResponseGeneratorVersion,
  materials: readonly MaterialDefinition[],
): { readonly sortie: GeneratedSortie; readonly roads: CapturedRoadNetwork } {
  const cargoVersion =
    version === AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION
      ? CARGO_DESERT_FINE_GENERATOR_VERSION
      : version === AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION
        : version === AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION
          ? CARGO_FOREST_FINE_GENERATOR_VERSION
          : CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const { sortie: cargo, roads } = buildCargoSortie(seed, cargoVersion, materials);
  const sortie = addAirfieldResponse(cargo);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Airfield-response sortie requires a seeded base mission.');
  }
  const forest =
    version === AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION ||
    version === AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const suffix =
    version === AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION
      ? 'v153'
      : version === AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? 'v154'
        : version === AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION
          ? 'v155'
          : 'v156';
  return {
    roads,
    sortie: {
      ...sortie,
      mission: {
        ...sortie.mission,
        id: `${forest ? 'forest' : 'desert'}-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
        source: { ...sortie.mission.source, generatorVersion: version },
      },
    },
  };
}

function generateAirfieldResponseSortie(
  seed: number,
  version: AirfieldResponseGeneratorVersion,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  return buildAirfieldResponseSortie(seed, version, materials).sortie;
}

/** Adds independently optional wide interaction pads to the complete 256-unit Desert/Fine sortie. */
function generateExpandedWideHoverPadsDesertSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const { sortie: base, roads } = buildAirfieldResponseSortie(
    seed,
    AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION,
    materials,
  );
  const upgraded = addWideInstallationHoverPads(base, roads);
  const sortie = upgraded === base ? base : refreshConvoyCargoExclusions(upgraded);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Expanded wide hover pads require a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v161-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Adds independently optional wide interaction pads to the complete 256-unit Forest/Fine sortie. */
function generateExpandedWideHoverPadsForestSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const { sortie: base, roads } = buildAirfieldResponseSortie(
    seed,
    AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION,
    materials,
  );
  const upgraded = addWideInstallationHoverPads(base, roads);
  const sortie = upgraded === base ? base : refreshConvoyCargoExclusions(upgraded);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Expanded forest wide hover pads require a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `forest-sortie-v162-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Adds independently optional wide interaction pads to the complete 256-unit Desert/Extra Fine sortie. */
function generateExpandedWideHoverPadsDesertExtraFineSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const { sortie: base, roads } = buildAirfieldResponseSortie(
    seed,
    AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    materials,
  );
  const upgraded = addWideInstallationHoverPads(base, roads);
  const sortie = upgraded === base ? base : refreshConvoyCargoExclusions(upgraded);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Expanded desert extra-fine wide hover pads require a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v163-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Adds independently optional wide interaction pads to the complete 256-unit Forest/Extra Fine sortie. */
function generateExpandedWideHoverPadsForestExtraFineSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const { sortie: base, roads } = buildAirfieldResponseSortie(
    seed,
    AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    materials,
  );
  const upgraded = addWideInstallationHoverPads(base, roads);
  const sortie = upgraded === base ? base : refreshConvoyCargoExclusions(upgraded);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Expanded forest extra-fine wide hover pads require a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `forest-sortie-v164-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Wraps immutable 1.61 terrain and content with two deterministic ammunition-drop sites. */
function generateAmmoDropDesertFineSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
  version:
    typeof AMMO_DROP_DESERT_FINE_GENERATOR_VERSION | typeof COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION,
): GeneratedSortie {
  const base = generateExpandedWideHoverPadsDesertSortie(seed, materials);
  const sortie = addAmmoDrop(base);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Expanded ammunition-drop sortie requires a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v${version === AMMO_DROP_DESERT_FINE_GENERATOR_VERSION ? 165 : 167}-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: version,
      },
    },
  };
}

/** Wraps immutable 1.67 content with one exact actor-bound field assignment. */
function generateFieldObjectivesDesertFineSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const base = generateAmmoDropDesertFineSortie(
    seed,
    materials,
    COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION,
  );
  const sortie = addFieldObjective(base);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Field-objective sortie requires a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v168-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/**
 * Wraps immutable 1.67 content with the published actor assignment on half of
 * seeds and one authored destructible-structure assignment on the other half.
 */
function generateStructureObjectivesDesertFineSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const base = generateAmmoDropDesertFineSortie(
    seed,
    materials,
    COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION,
  );
  const sortie = (seed & 16) === 0 ? addFieldObjective(base) : addStructureObjective(base);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Structure-objective sortie requires a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v169-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Wraps immutable 1.69 content with one named recovery at an established wide hover site. */
function generateRecoveryObjectivesDesertFineSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const base = generateStructureObjectivesDesertFineSortie(seed, materials);
  const sortie = addRecoveryObjective(base);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Recovery-objective sortie requires a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v170-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Replaces the appended combat assignment with seeded observation work and keeps named recovery. */
function generateReconObjectivesDesertFineSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const sortie =
    (seed & 7) === 0
      ? addRecoveryObjective(
          addReconObjective(
            generateAmmoDropDesertFineSortie(seed, materials, COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION),
          ),
        )
      : generateRecoveryObjectivesDesertFineSortie(seed, materials);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Reconnaissance-objective sortie requires a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v171-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Replaces one seeded field assignment with bounded timed defense and keeps recovery. */
function generateDefenseObjectivesDesertFineSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const sortie =
    (seed & 7) === 1
      ? addDefenseObjective(generateRecoveryObjectivesDesertFineSortie(seed, materials))
      : generateReconObjectivesDesertFineSortie(seed, materials);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Defense-objective sortie requires a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v172-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Wraps immutable 1.62 content with explicit combustible tree and timber ownership. */
function generateSceneryFireForestFineSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const base = generateExpandedWideHoverPadsForestSortie(seed, materials);
  const sortie = addSceneryFireOwnership(base);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Scenery-fire forest sortie requires a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `forest-sortie-v166-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Runs the same Large terrain pipeline at both sizes without registering a generator identity. */
export function generateScaledLargeDesertFixture(seed: number, worldSize: TerrainScaleSize): GeneratedSortie {
  if (worldSize === LARGE_WORLD_SIZE) return generateSortie(seed, LARGE_DESERT_FINE_GENERATOR_VERSION);
  if (worldSize !== TERRAIN_SCALE_FIXTURE_SIZE)
    throw new RangeError(`Unsupported fixture size ${worldSize}.`);
  const { sortie } = buildLargeDesertSortie(seed, EXPLOSIVE_DESERT_PALETTE, worldSize);
  const contentId = 'desert-scale-1024';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `${contentId}-${seed.toString(16).padStart(8, '0')}`,
      source: { type: 'authored', contentId, contentVersion: '1.0.0' },
    },
  };
}

/** Builds Large Fine terrain through the authoritative feature pipeline. */
function buildLargeDesertSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
  worldSize: TerrainScaleSize = LARGE_WORLD_SIZE,
): { readonly sortie: GeneratedSortie; readonly roads: CapturedRoadNetwork } {
  const camp = generateSortieInternal(seed, CAMP_FINE_GENERATOR_VERSION, materials, {
    expanded: true,
    worldSize,
  });
  const base = decorateDesert(addMilitaryInstallations(addExpandedHydrology(camp)));
  const roads = captureRoadNetwork(base);
  const operation = addInstallationOperations(base);
  const armed = addExplosiveInstallations(operation, installationOperationProtectedFootprints(operation));
  const sortie = addRoadConvoy(armed, roads);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Large desert sortie requires a seeded base mission.');
  }
  return {
    roads,
    sortie: {
      ...sortie,
      mission: {
        ...sortie.mission,
        id: `desert-sortie-v148-${seed.toString(16).padStart(8, '0')}`,
        source: { ...sortie.mission.source, generatorVersion: LARGE_DESERT_FINE_GENERATOR_VERSION },
      },
    },
  };
}

function generateLargeDesertSortie(seed: number, materials: readonly MaterialDefinition[]): GeneratedSortie {
  return buildLargeDesertSortie(seed, materials).sortie;
}

/** Wraps the immutable 1.48 Large world with optional encounters, cargo and airfield response. */
function generateLargeOperationsDesertSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const sortie = addAirfieldResponse(
    addConvoyCargo(addLargeBattlefieldEncounters(generateLargeDesertSortie(seed, materials))),
  );
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Large operations desert sortie requires a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v157-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
      },
    },
  };
}

/** Adds destructible roadside scenery before selecting convoy cargo and the optional launch corridor. */
function buildCheckpointInfrastructureDesertSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): { readonly sortie: GeneratedSortie; readonly roads: CapturedRoadNetwork } {
  const { sortie: base, roads } = buildLargeDesertSortie(seed, materials);
  const withEncounters = addLargeBattlefieldEncounters(base);
  const withInfrastructure = addLargeCheckpointInfrastructure(withEncounters, roads);
  const sortie = addAirfieldResponse(addConvoyCargo(withInfrastructure));
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Large checkpoint infrastructure requires a seeded base mission.');
  }
  return {
    roads,
    sortie: {
      ...sortie,
      mission: {
        ...sortie.mission,
        id: `desert-sortie-v158-${seed.toString(16).padStart(8, '0')}`,
        source: {
          ...sortie.mission.source,
          generatorVersion: CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
        },
      },
    },
  };
}

function generateCheckpointInfrastructureDesertSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  return buildCheckpointInfrastructureDesertSortie(seed, materials).sortie;
}

/** Grades eligible pickup areas only after every original Large encounter is authored. */
function buildWideHoverPadsDesertSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): { readonly sortie: GeneratedSortie; readonly roads: CapturedRoadNetwork } {
  const { sortie: base, roads } = buildCheckpointInfrastructureDesertSortie(seed, materials);
  const upgraded = addWideInstallationHoverPads(base, roads);
  const sortie = upgraded === base ? base : refreshConvoyCargoExclusions(upgraded);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Large wide hover pads require a seeded base mission.');
  }
  return {
    roads,
    sortie: {
      ...sortie,
      mission: {
        ...sortie.mission,
        id: `desert-sortie-v159-${seed.toString(16).padStart(8, '0')}`,
        source: {
          ...sortie.mission.source,
          generatorVersion: WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
        },
      },
    },
  };
}

function generateWideHoverPadsDesertSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  return buildWideHoverPadsDesertSortie(seed, materials).sortie;
}

/** Adds a complete optional strategic battery after all prior site builders finish. */
function generateStrategicBatteryDesertSortie(
  seed: number,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const { sortie: base, roads } = buildWideHoverPadsDesertSortie(seed, materials);
  const battery = addStrategicFieldBattery(base, roads);
  const sortie = battery === base ? base : refreshConvoyCargoExclusions(battery);
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Large strategic battery requires a seeded base mission.');
  }
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `desert-sortie-v160-${seed.toString(16).padStart(8, '0')}`,
      source: {
        ...sortie.mission.source,
        generatorVersion: STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
      },
    },
  };
}

function generateOperationsSortie(
  seed: number,
  version: OperationsGeneratorVersion,
  materials: readonly MaterialDefinition[],
): GeneratedSortie {
  const baseVersion =
    version === OPERATIONS_DESERT_FINE_GENERATOR_VERSION
      ? BASE_DESERT_FINE_GENERATOR_VERSION
      : version === OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION
        : version === OPERATIONS_FOREST_FINE_GENERATOR_VERSION
          ? BASE_FOREST_FINE_GENERATOR_VERSION
          : BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const operationSortie = addInstallationOperations(generateSortieInternal(seed, baseVersion, materials));
  const sortie = addExplosiveInstallations(
    operationSortie,
    installationOperationProtectedFootprints(operationSortie),
  );
  if (sortie.mission.source.type !== 'seeded') {
    throw new Error('Installation operation sortie requires a seeded base mission.');
  }
  const forest =
    version === OPERATIONS_FOREST_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION;
  const suffix =
    version === OPERATIONS_DESERT_FINE_GENERATOR_VERSION
      ? 'v140'
      : version === OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION
        ? 'v141'
        : version === OPERATIONS_FOREST_FINE_GENERATOR_VERSION
          ? 'v142'
          : 'v143';
  return {
    ...sortie,
    mission: {
      ...sortie.mission,
      id: `${forest ? 'forest' : 'desert'}-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
      source: { ...sortie.mission.source, generatorVersion: version },
    },
  };
}

function createStrategicRoster(seed: number): readonly StrategicAssignment[] {
  const random = new SeededRandom((seed ^ STRATEGIC_ROSTER_SALT) >>> 0);
  const infantry = GROUND_VARIANTS.infantry[random.integer(0, GROUND_VARIANTS.infantry.length - 1)]!;
  const defense = STRATEGIC_DEFENSE_VARIANTS[random.integer(0, STRATEGIC_DEFENSE_VARIANTS.length - 1)]!;
  const launcher = STRATEGIC_LAUNCHER_VARIANTS[random.integer(0, STRATEGIC_LAUNCHER_VARIANTS.length - 1)]!;
  const roadRole = random.boolean() ? 'recon' : 'armored';
  const roadChoices = GROUND_VARIANTS[roadRole];
  const road = roadChoices[random.integer(0, roadChoices.length - 1)]!;
  const fixed = [
    { role: 'infantry' as const, variant: infantry },
    { role: 'strategic-defense' as const, variant: defense },
    { role: 'launcher' as const, variant: launcher },
  ];
  for (let index = fixed.length - 1; index > 0; index -= 1) {
    const other = random.integer(0, index);
    [fixed[index], fixed[other]] = [fixed[other]!, fixed[index]!];
  }
  return [
    ...FIXED_GROUND_SLOT_IDS.map((slotId, index) => ({
      slotId,
      ...fixed[index]!,
      mobile: false,
    })),
    { slotId: 'patrol-scout', role: 'road', variant: road, mobile: true },
  ];
}

/**
 * Reconstructs the published 1.3 physical layout at a denser authoritative grid.
 * Authored surfaces are subdivided exactly while untouched sand terrain gains
 * sub-unit height samples. Gameplay positions and mission distances stay fixed.
 */
function generateFineSortie(
  seed: number,
  version: typeof HALF_RESOLUTION_GENERATOR_VERSION | typeof QUARTER_RESOLUTION_GENERATOR_VERSION,
  voxelSize: 0.5 | 0.25,
  materials: readonly MaterialDefinition[],
  context?: GenerationContext,
): GeneratedSortie {
  const coarse =
    context === undefined
      ? generatePatrolSortie(seed, RIDGE_GENERATOR_VERSION)
      : generateExpandedPatrolSortie(seed, context.worldSize ?? EXPANDED_WORLD_SIZE);
  const scale = 1 / voxelSize;
  // Large terrain is built a chunk column at a time. The 192-page decoded cache
  // holds 6 MiB of dense voxels, including room for camera, halos and lookahead.
  const streaming = (context?.worldSize ?? 0) >= LARGE_WORLD_SIZE;
  const world = new VoxelWorld({
    dimensions: {
      x: coarse.world.dimensions.x * scale,
      y: coarse.world.dimensions.y * scale,
      z: coarse.world.dimensions.z * scale,
    },
    ...(streaming ? { residentChunkLimit: 192 } : {}),
    chunkSize: 32,
    voxelSize,
    materials,
  });
  const naturalColumns = identifyNaturalColumns(coarse);
  const { x: coarseWidth, z: coarseDepth } = coarse.world.dimensions;
  const naturalHeightfield = (originX: number, originZ: number): TerrainHeightfield | undefined => {
    const size = world.chunkSize;
    const coarseOriginX = originX / scale;
    const coarseOriginZ = originZ / scale;
    const coarseEndX = coarseOriginX + size / scale;
    const coarseEndZ = coarseOriginZ + size / scale;
    if (coarseEndX > coarseWidth || coarseEndZ > coarseDepth) return undefined;
    for (let z = coarseOriginZ; z < coarseEndZ; z += 1) {
      for (let x = coarseOriginX; x < coarseEndX; x += 1) {
        if (naturalColumns[x + coarseWidth * z] === 0) return undefined;
      }
    }

    const columns = new Uint8Array(size ** 2);
    for (let z = 0; z < size; z += 1) {
      for (let x = 0; x < size; x += 1) {
        columns[x + size * z] = fineTerrainColumn(seed, originX + x, originZ + z, voxelSize);
      }
    }
    return { baseMaterialId: ROCK, capMaterialId: SAND, capDepth: 2 * scale, columns };
  };

  world.initializeTerrain(
    (fineX, fineZ, column) => {
      const coarseX = Math.floor(fineX / scale);
      const coarseZ = Math.floor(fineZ / scale);
      if (naturalColumns[coarseX + coarseWidth * coarseZ] !== 0) {
        const sampled = fineTerrainColumn(seed, fineX, fineZ, voxelSize);
        const fineTop = sampled & ~TERRAIN_HEIGHTFIELD_NO_CAP;
        const rockyOutcrop = sampled !== fineTop;
        const rockTop = rockyOutcrop ? fineTop : Math.max(0, fineTop - 2 * scale);
        column.fill(ROCK, 0, rockTop);
        column.fill(SAND, rockTop, fineTop);
        return;
      }
      const coarseTop = coarse.world.getColumnSurfaceHeight(coarseX, coarseZ) ?? 0;
      for (let y = 0; y < coarseTop; y += 1) {
        column.fill(coarse.world.getVoxel(coarseX, y, coarseZ), y * scale, (y + 1) * scale);
      }
    },
    streaming && voxelSize === 0.5 ? naturalHeightfield : undefined,
  );

  const structures = coarse.structures.map((structure) => ({
    id: structure.id,
    cells: structure.cells.flatMap((cell) => subdivideCell(cell, scale)),
  }));
  const suffix = version === HALF_RESOLUTION_GENERATOR_VERSION ? 'v14' : 'v15';
  const mission = {
    ...coarse.mission,
    id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
    source: { ...coarse.mission.source, generatorVersion: version },
  };
  return { ...coarse, mission, world, structures, materials };
}

type DetailGeneratorVersion = typeof DETAIL_HALF_GENERATOR_VERSION | typeof DETAIL_QUARTER_GENERATOR_VERSION;
type FineGeneratorVersion =
  typeof HALF_RESOLUTION_GENERATOR_VERSION | typeof QUARTER_RESOLUTION_GENERATOR_VERSION;

interface StructureBounds {
  readonly min: VoxelCoordinate;
  readonly max: VoxelCoordinate;
}

interface StructureDetailPlan {
  readonly removals: Map<string, VoxelCoordinate>;
  readonly replacements: Map<string, VoxelEdit>;
  readonly additions: Map<string, VoxelEdit>;
}

/** Adds authored, destructible silhouette and facade detail without moving gameplay landmarks. */
function generateDetailedFineSortie(
  seed: number,
  version: DetailGeneratorVersion,
  baseVersion: FineGeneratorVersion,
  voxelSize: 0.5 | 0.25,
  materials: readonly MaterialDefinition[],
  context?: GenerationContext,
): GeneratedSortie {
  const sortie = generateFineSortie(seed, baseVersion, voxelSize, materials, context);
  const scale = 1 / voxelSize;
  const occupied = new Set(
    sortie.structures.flatMap(({ cells }) => cells.map((coordinate) => coordinateKey(coordinate))),
  );
  const structures = sortie.structures.map((structure) =>
    applyStructureDetails(sortie.world, structure, occupied, scale),
  );
  const suffix = version === DETAIL_HALF_GENERATOR_VERSION ? 'v16' : 'v17';
  const mission = {
    ...sortie.mission,
    id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
    source: { ...sortie.mission.source, generatorVersion: version },
  };
  return { ...sortie, mission, structures };
}

function applyStructureDetails(
  world: VoxelWorld,
  definition: StructureDefinition,
  occupied: Set<string>,
  scale: number,
): StructureDefinition {
  const bounds = structureBounds(definition);
  const plan: StructureDetailPlan = {
    removals: new Map(),
    replacements: new Map(),
    additions: new Map(),
  };
  const detailThickness = Math.max(1, scale / 2);

  switch (definition.id) {
    case 'service-shelter':
      planFacadeDetails(definition, bounds, plan, scale, detailThickness, CONCRETE);
      planShelterRoof(bounds, plan, scale, detailThickness);
      break;
    case 'bunker-redoubt':
      planFacadeDetails(definition, bounds, plan, scale, detailThickness, METAL);
      planBunkerParapet(bounds, plan, scale, detailThickness);
      break;
    case 'warehouse-hammer':
      planFacadeDetails(definition, bounds, plan, scale, detailThickness, METAL);
      planWarehouseVents(bounds, plan, scale, detailThickness);
      break;
    case 'watchtower-kite':
      planWatchtowerRail(bounds, plan, scale, detailThickness);
      break;
    case 'checkpoint-wall':
      planWallEndPosts(bounds, plan, scale);
      break;
  }

  for (const key of plan.removals.keys()) occupied.delete(key);
  for (const [key, { coordinate }] of plan.additions) {
    if (occupied.has(key)) throw new Error(`Generated overlapping detail cell ${key}.`);
    if (world.getVoxel(coordinate.x, coordinate.y, coordinate.z) !== 0) {
      throw new Error(`Generated detail cell ${key} would overwrite an occupied voxel.`);
    }
    occupied.add(key);
  }

  const cells = definition.cells.filter((coordinate) => !plan.removals.has(coordinateKey(coordinate)));
  cells.push(...[...plan.additions.values()].map(({ coordinate }) => coordinate));
  world.applyEdits([
    ...[...plan.removals.values()].map((coordinate) => ({ coordinate, materialId: 0 })),
    ...[...plan.replacements.entries()].filter(([key]) => !plan.removals.has(key)).map(([, edit]) => edit),
    ...plan.additions.values(),
  ]);
  return { id: definition.id, cells };
}

function planFacadeDetails(
  definition: StructureDefinition,
  bounds: StructureBounds,
  plan: StructureDetailPlan,
  scale: number,
  detailThickness: number,
  bandMaterial: number,
): void {
  const roofBottom = bounds.max.y - scale + 1;
  const wallTop = roofBottom - 1;
  const bandBottom = wallTop - detailThickness + 1;
  const backWallStart = bounds.max.z - scale + 1;
  const apertureRanges = [
    [bounds.min.x + scale, bounds.min.x + 2 * scale - 1],
    [bounds.max.x - 2 * scale + 1, bounds.max.x - scale],
  ] as const;

  for (const coordinate of definition.cells) {
    const perimeter =
      coordinate.x < bounds.min.x + scale ||
      coordinate.x > bounds.max.x - scale ||
      coordinate.z < bounds.min.z + scale ||
      coordinate.z > bounds.max.z - scale;
    if (perimeter && coordinate.y >= bandBottom && coordinate.y <= wallTop) {
      planReplacement(plan, coordinate, bandMaterial);
    }
    const aperture = apertureRanges.some(([minX, maxX]) => coordinate.x >= minX && coordinate.x <= maxX);
    if (aperture && coordinate.z >= backWallStart && coordinate.y >= bandBottom && coordinate.y <= wallTop) {
      planRemoval(plan, coordinate);
    }
  }
}

function planShelterRoof(
  bounds: StructureBounds,
  plan: StructureDetailPlan,
  scale: number,
  thickness: number,
): void {
  const y = bounds.max.y + 1;
  for (const x of [bounds.min.x, bounds.max.x - thickness + 1]) {
    for (const z of [bounds.min.z, bounds.max.z - thickness + 1]) {
      planBox(plan, { x, y, z }, { x: thickness, y: scale, z: thickness }, METAL);
    }
  }
  const centerX = Math.floor((bounds.min.x + bounds.max.x - scale + 1) / 2);
  const centerZ = Math.floor((bounds.min.z + bounds.max.z - scale + 1) / 2);
  planBox(plan, { x: centerX, y, z: centerZ }, { x: scale, y: thickness, z: scale }, METAL);
}

function planBunkerParapet(
  bounds: StructureBounds,
  plan: StructureDetailPlan,
  scale: number,
  thickness: number,
): void {
  const y = bounds.max.y + 1;
  const segment = 2 * scale;
  for (const x of [bounds.min.x, bounds.max.x - segment + 1]) {
    for (const z of [bounds.min.z, bounds.max.z - thickness + 1]) {
      planBox(plan, { x, y, z }, { x: segment, y: thickness, z: thickness }, METAL);
    }
  }
  for (const z of [bounds.min.z, bounds.max.z - segment + 1]) {
    for (const x of [bounds.min.x, bounds.max.x - thickness + 1]) {
      planBox(plan, { x, y, z }, { x: thickness, y: thickness, z: segment }, METAL);
    }
  }
}

function planWarehouseVents(
  bounds: StructureBounds,
  plan: StructureDetailPlan,
  scale: number,
  thickness: number,
): void {
  const centerX = Math.floor((bounds.min.x + bounds.max.x - 2 * scale + 1) / 2);
  const y = bounds.max.y + 1;
  for (const z of [bounds.min.z + 2 * scale, bounds.max.z - 3 * scale + 1]) {
    planBox(plan, { x: centerX, y, z }, { x: 2 * scale, y: thickness, z: scale }, CONCRETE);
  }
}

function planWatchtowerRail(
  bounds: StructureBounds,
  plan: StructureDetailPlan,
  scale: number,
  thickness: number,
): void {
  const top = bounds.max.y + scale;
  for (const x of [bounds.min.x, bounds.max.x - thickness + 1]) {
    for (const z of [bounds.min.z, bounds.max.z - thickness + 1]) {
      planBox(plan, { x, y: bounds.max.y + 1, z }, { x: thickness, y: scale, z: thickness }, METAL);
    }
  }
  planBox(
    plan,
    { x: bounds.min.x, y: top, z: bounds.min.z },
    { x: bounds.max.x - bounds.min.x + 1, y: thickness, z: thickness },
    METAL,
  );
  planBox(
    plan,
    { x: bounds.min.x, y: top, z: bounds.max.z - thickness + 1 },
    { x: bounds.max.x - bounds.min.x + 1, y: thickness, z: thickness },
    METAL,
  );
  planBox(
    plan,
    { x: bounds.min.x, y: top, z: bounds.min.z },
    { x: thickness, y: thickness, z: bounds.max.z - bounds.min.z + 1 },
    METAL,
  );
  planBox(
    plan,
    { x: bounds.max.x - thickness + 1, y: top, z: bounds.min.z },
    { x: thickness, y: thickness, z: bounds.max.z - bounds.min.z + 1 },
    METAL,
  );
}

function planWallEndPosts(bounds: StructureBounds, plan: StructureDetailPlan, scale: number): void {
  const y = bounds.max.y + 1;
  const sizeX = bounds.max.x - bounds.min.x + 1;
  const sizeZ = bounds.max.z - bounds.min.z + 1;
  if (sizeX > sizeZ) {
    for (const x of [bounds.min.x, bounds.max.x - scale + 1]) {
      planBox(plan, { x, y, z: bounds.min.z }, { x: scale, y: scale, z: sizeZ }, METAL);
    }
  } else {
    for (const z of [bounds.min.z, bounds.max.z - scale + 1]) {
      planBox(plan, { x: bounds.min.x, y, z }, { x: sizeX, y: scale, z: scale }, METAL);
    }
  }
}

function planBox(
  plan: StructureDetailPlan,
  start: VoxelCoordinate,
  size: VoxelCoordinate,
  materialId: number,
): void {
  for (let z = start.z; z < start.z + size.z; z += 1) {
    for (let y = start.y; y < start.y + size.y; y += 1) {
      for (let x = start.x; x < start.x + size.x; x += 1) {
        const coordinate = { x, y, z };
        plan.additions.set(coordinateKey(coordinate), { coordinate, materialId });
      }
    }
  }
}

function planRemoval(plan: StructureDetailPlan, coordinate: VoxelCoordinate): void {
  plan.removals.set(coordinateKey(coordinate), coordinate);
}

function planReplacement(plan: StructureDetailPlan, coordinate: VoxelCoordinate, materialId: number): void {
  plan.replacements.set(coordinateKey(coordinate), { coordinate, materialId });
}

function structureBounds(definition: StructureDefinition): StructureBounds {
  const first = definition.cells[0];
  if (first === undefined) throw new Error(`Generated empty structure ${definition.id}.`);
  const min = { ...first };
  const max = { ...first };
  for (const coordinate of definition.cells.slice(1)) {
    min.x = Math.min(min.x, coordinate.x);
    min.y = Math.min(min.y, coordinate.y);
    min.z = Math.min(min.z, coordinate.z);
    max.x = Math.max(max.x, coordinate.x);
    max.y = Math.max(max.y, coordinate.y);
    max.z = Math.max(max.z, coordinate.z);
  }
  return { min, max };
}

function coordinateKey({ x, y, z }: VoxelCoordinate): string {
  return `${x},${y},${z}`;
}

function identifyNaturalColumns(sortie: GeneratedSortie): Uint8Array {
  const width = sortie.world.dimensions.x;
  const depth = sortie.world.dimensions.z;
  const result = new Uint8Array(width * depth);
  const connectedRoadSegments =
    sortie.mission.worldSize.x > WORLD_SIZE ? collectExpandedRoadSegments(sortie) : [];
  for (let z = 0; z < depth; z += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isAuthoredColumn(sortie, x, z, connectedRoadSegments) && matchesGeneratedTerrain(sortie, x, z)) {
        result[x + width * z] = 1;
      }
    }
  }
  return result;
}

function matchesGeneratedTerrain(sortie: GeneratedSortie, x: number, z: number): boolean {
  const height = terrainHeight(sortie.mission.seed, x, z);
  const rockyOutcrop = height >= 8 && coordinateNoise(sortie.mission.seed, x >> 2, z >> 2) > 0.63;
  const top = sortie.world.getColumnSurfaceHeight(x, z) ?? 0;
  if (top !== height) return false;
  for (let y = 0; y < height; y += 1) {
    const expected = y < height - 2 || rockyOutcrop ? ROCK : SAND;
    if (sortie.world.getVoxel(x, y, z) !== expected) return false;
  }
  return true;
}

function subdivideCell(coordinate: Readonly<VoxelCoordinate>, scale: number): VoxelCoordinate[] {
  const cells: VoxelCoordinate[] = [];
  for (let z = 0; z < scale; z += 1) {
    for (let y = 0; y < scale; y += 1) {
      for (let x = 0; x < scale; x += 1) {
        cells.push({
          x: coordinate.x * scale + x,
          y: coordinate.y * scale + y,
          z: coordinate.z * scale + z,
        });
      }
    }
  }
  return cells;
}

function isAuthoredColumn(
  sortie: GeneratedSortie,
  x: number,
  z: number,
  connectedRoadSegments: readonly (readonly [Point2, Point2])[],
): boolean {
  const centerX = x + 0.5;
  const centerZ = z + 0.5;
  if (
    sortie.landmarks.some((landmark) => {
      const authoredRadius =
        AUTHORED_FLATTEN_RADIUS[landmark.id] ?? (landmark.kind === 'threat' ? 2 : landmark.radius);
      return (
        Math.abs(centerX - landmark.position.x) <= authoredRadius &&
        Math.abs(centerZ - landmark.position.z) <= authoredRadius
      );
    })
  ) {
    return true;
  }
  if (
    connectedRoadSegments.some(
      ([start, end]) =>
        distanceToSegment({ x: centerX, z: centerZ }, start, end) <= CONNECTED_ROAD_RADIUS + 1,
    )
  ) {
    return true;
  }
  const patrol = sortie.combat.threats?.find(({ patrol }) => patrol !== undefined)?.patrol;
  return (
    patrol !== undefined && distanceToLoop({ x: centerX, z: centerZ }, patrol.waypoints) <= PATROL_ROAD_RADIUS
  );
}

function collectExpandedRoadSegments(sortie: GeneratedSortie): readonly (readonly [Point2, Point2])[] {
  const find = (id: string): Point2 | undefined =>
    sortie.landmarks.find(({ id: candidate }) => candidate === id)?.position;
  const spawn = find('pilot-spawn');
  const service = find('service-shelter');
  const wall = find('checkpoint-wall');
  const bunker = find('bunker-redoubt');
  const warehouse = find('warehouse-hammer');
  const tower = find('watchtower-kite');
  const extraction = find('sortie-extraction');
  const objective = sortie.landmarks.find(({ kind }) => kind === 'objective')?.position;
  const supplies = sortie.landmarks.filter(({ kind }) => kind === 'supply').map(({ position }) => position);
  const patrol = sortie.combat.threats?.find(({ patrol: candidate }) => candidate !== undefined)?.patrol;
  return createExpandedRoadSegments({
    spawn,
    service,
    forwardSupply: supplies[0],
    wall,
    bunker,
    deepSupply: supplies[1],
    warehouse,
    objective,
    tower,
    extraction,
    patrolAccess: patrol?.waypoints[0],
  });
}

const AUTHORED_FLATTEN_RADIUS: Readonly<Record<string, number>> = Object.freeze({
  'service-shelter': 5,
  'bunker-redoubt': 8,
  'warehouse-hammer': 9,
  'watchtower-kite': 6,
  'checkpoint-wall': 7,
});

function generateLegacySortie(seed: number): GeneratedSortie {
  assertSeed(seed);
  const random = new SeededRandom(seed);
  const world = createWorld(seed);
  const spawn = jitter(random, { x: 20, z: 20 }, 2);
  return assembleSortie({
    seed,
    version: GENERATOR_VERSION,
    missionId: `desert-sortie-${seed.toString(16).padStart(8, '0')}`,
    world,
    placement: {
      spawn,
      extraction: jitter(random, { x: 22, z: 40 }, 2),
      pickup: jitter(random, { x: 46, z: 62 }, 3),
      bunker: jitter(random, { x: 91, z: 35 }, 3),
      warehouse: jitter(random, { x: 91, z: 94 }, 3),
      tower: jitter(random, { x: 40, z: 93 }, 3),
      wall: jitter(random, { x: 66, z: 70 }, 2),
      forwardSupply: jitter(random, { x: 51, z: 27 }, 2),
      deepSupply: jitter(random, { x: 108, z: 69 }, 2),
      // This published placement intentionally follows the jittered spawn.
      serviceShelter: { x: spawn.x + 15, z: spawn.z - 9 },
    },
    contentRandom: random,
    targetIds: TARGET_PAIRS[0],
  });
}

function generateVariedSortie(seed: number): GeneratedSortie {
  assertSeed(seed);
  // Layout selection is isolated from content jitter and rescue/retrieval selection so
  // adding another layout decision cannot silently perturb the other generated content.
  const layoutRandom = new SeededRandom((seed ^ 0x7f4a_7c15) >>> 0);
  const contentRandom = new SeededRandom(seed);
  const layout = VARIED_LAYOUTS[layoutRandom.integer(0, VARIED_LAYOUTS.length - 1)]!;
  const targetIds = TARGET_PAIRS[layoutRandom.integer(0, TARGET_PAIRS.length - 1)]!;
  const world = createWorld(seed);
  return assembleSortie({
    seed,
    version: VARIED_GENERATOR_VERSION,
    missionId: `desert-sortie-v11-${seed.toString(16).padStart(8, '0')}`,
    world,
    placement: {
      spawn: jitter(contentRandom, layout.spawn, 2),
      extraction: jitter(contentRandom, layout.extraction, 2),
      pickup: jitter(contentRandom, layout.pickup, 3),
      bunker: jitter(contentRandom, layout.bunker, 3),
      warehouse: jitter(contentRandom, layout.warehouse, 3),
      tower: jitter(contentRandom, layout.tower, 3),
      wall: jitter(contentRandom, layout.wall, 2),
      forwardSupply: jitter(contentRandom, layout.forwardSupply, 2),
      deepSupply: jitter(contentRandom, layout.deepSupply, 2),
      serviceShelter: layout.serviceShelter,
    },
    contentRandom,
    targetIds,
  });
}

function generatePatrolSortie(
  seed: number,
  version: typeof PATROL_GENERATOR_VERSION | typeof RIDGE_GENERATOR_VERSION,
): GeneratedSortie {
  assertSeed(seed);
  // Published 1.2 keeps its original three-layout table and independent random streams.
  const layouts = version === PATROL_GENERATOR_VERSION ? VARIED_LAYOUTS : RIDGE_LAYOUTS;
  const missionPrefix = version === PATROL_GENERATOR_VERSION ? 'desert-sortie-v12' : 'desert-sortie-v13';
  const layoutRandom = new SeededRandom((seed ^ 0x7f4a_7c15) >>> 0);
  const contentRandom = new SeededRandom(seed);
  const layout = layouts[layoutRandom.integer(0, layouts.length - 1)]!;
  const targetIds = TARGET_PAIRS[layoutRandom.integer(0, TARGET_PAIRS.length - 1)]!;
  const patrol = createPatrolAssembly(seed, PATROL_ROADS[layout.id]);
  const world = createWorld(seed);
  if (layout.id === 'ridge-outpost') paintRockRidge(world);
  return assembleSortie({
    seed,
    version,
    missionId: `${missionPrefix}-${seed.toString(16).padStart(8, '0')}`,
    world,
    placement: {
      spawn: jitter(contentRandom, layout.spawn, 2),
      extraction: jitter(contentRandom, layout.extraction, 2),
      pickup: jitter(contentRandom, layout.pickup, 3),
      bunker: jitter(contentRandom, layout.bunker, 3),
      warehouse: jitter(contentRandom, layout.warehouse, 3),
      tower: jitter(contentRandom, layout.tower, 3),
      wall: jitter(contentRandom, layout.wall, 2),
      forwardSupply: jitter(contentRandom, layout.forwardSupply, 2),
      deepSupply: jitter(contentRandom, layout.deepSupply, 2),
      serviceShelter: layout.serviceShelter,
    },
    contentRandom,
    targetIds,
    patrol,
  });
}

function generateExpandedPatrolSortie(
  seed: number,
  worldSize: ExpandedWorldSize = EXPANDED_WORLD_SIZE,
): GeneratedSortie {
  assertSeed(seed);
  const layoutRandom = new SeededRandom((seed ^ 0x7f4a_7c15) >>> 0);
  const contentRandom = new SeededRandom(seed);
  const sourceLayout = RIDGE_LAYOUTS[layoutRandom.integer(0, RIDGE_LAYOUTS.length - 1)]!;
  const targetIds = TARGET_PAIRS[layoutRandom.integer(0, TARGET_PAIRS.length - 1)]!;
  const placement: SortiePlacement = {
    spawn: jitter(contentRandom, expandPoint(sourceLayout.spawn, worldSize), 2),
    extraction: jitter(contentRandom, expandPoint(sourceLayout.extraction, worldSize), 2),
    pickup: jitter(contentRandom, expandPoint(sourceLayout.pickup, worldSize), 3),
    bunker: jitter(contentRandom, expandPoint(sourceLayout.bunker, worldSize), 3),
    warehouse: jitter(contentRandom, expandPoint(sourceLayout.warehouse, worldSize), 3),
    tower: jitter(contentRandom, expandPoint(sourceLayout.tower, worldSize), 3),
    wall: jitter(contentRandom, expandPoint(sourceLayout.wall, worldSize), 2),
    forwardSupply: jitter(contentRandom, expandPoint(sourceLayout.forwardSupply, worldSize), 2),
    deepSupply: jitter(contentRandom, expandPoint(sourceLayout.deepSupply, worldSize), 2),
    serviceShelter: expandPoint(sourceLayout.serviceShelter, worldSize),
  };
  const road = PATROL_ROADS[sourceLayout.id];
  const expandedRoad: PatrolRoad = {
    waypoints: [
      expandPoint(road.waypoints[0], worldSize),
      expandPoint(road.waypoints[1], worldSize),
      expandPoint(road.waypoints[2], worldSize),
      expandPoint(road.waypoints[3], worldSize),
    ],
    elevationPoint: expandPoint(road.elevationPoint, worldSize),
  };
  const world = createWorld(seed, worldSize);
  if (sourceLayout.id === 'ridge-outpost') paintExpandedRockRidge(world, worldSize);
  return assembleSortie({
    seed,
    version: RIDGE_GENERATOR_VERSION,
    missionId: `desert-sortie-expanded-base-${seed.toString(16).padStart(8, '0')}`,
    world,
    placement,
    contentRandom,
    targetIds,
    patrol: createPatrolAssembly(seed, expandedRoad),
    connectedRoads: createConnectedRoads(placement, expandedRoad),
  });
}

function expandPoint(point: Point2, worldSize: ExpandedWorldSize): Point2 {
  const scale = worldSize / EXPANDED_WORLD_SIZE;
  return { x: Math.round(scale * (16 + point.x * 1.75)), z: Math.round(scale * (16 + point.z * 1.75)) };
}

function createConnectedRoads(
  placement: SortiePlacement,
  patrolRoad: PatrolRoad,
): readonly (readonly Point2[])[] {
  return expandedRoadRoutes({
    spawn: placement.spawn,
    service: placement.serviceShelter,
    forwardSupply: placement.forwardSupply,
    wall: placement.wall,
    bunker: placement.bunker,
    deepSupply: placement.deepSupply,
    warehouse: placement.warehouse,
    objective: placement.pickup,
    tower: placement.tower,
    extraction: placement.extraction,
    patrolAccess: patrolRoad.waypoints[0],
  });
}

function createWorld(seed: number, worldSize = WORLD_SIZE): VoxelWorld {
  const world = new VoxelWorld({
    dimensions: { x: worldSize, y: WORLD_HEIGHT, z: worldSize },
    chunkSize: 16,
    materials: MATERIALS,
  });
  world.initializeTerrain((x, z, column) => {
    const height = terrainHeight(seed, x, z);
    const rockyOutcrop = height >= 8 && coordinateNoise(seed, x >> 2, z >> 2) > 0.63;
    column.fill(ROCK, 0, height);
    if (!rockyOutcrop) column.fill(SAND, Math.max(0, height - 2), height);
  });
  return world;
}

function assembleSortie({
  seed,
  version,
  missionId,
  world,
  placement,
  contentRandom,
  targetIds,
  patrol,
  connectedRoads,
}: SortieAssembly): GeneratedSortie {
  const {
    spawn,
    extraction,
    pickup,
    bunker: bunkerCenter,
    warehouse: warehouseCenter,
    tower: towerCenter,
    wall: wallCenter,
    forwardSupply,
    deepSupply,
    serviceShelter,
  } = placement;

  const operationalPads = [
    [spawn, 7],
    [extraction, 7],
    [pickup, 6],
    [bunkerCenter, 8],
    [warehouseCenter, 9],
    [towerCenter, 6],
    [wallCenter, 7],
    [forwardSupply, 5],
    [deepSupply, 5],
    [serviceShelter, 5],
  ] as const;
  for (const [center, radius] of operationalPads) {
    flattenPad(world, center, radius, terrainHeight(seed, center.x, center.z));
  }

  if (connectedRoads === undefined) {
    paintHelipad(world, spawn, true);
    paintHelipad(world, extraction, false);
  }
  paintTrack(world, spawn, extraction);
  paintTrack(world, spawn, serviceShelter);
  paintTrack(world, serviceShelter, forwardSupply);
  for (const route of connectedRoads ?? []) gradeConnectedRoad(world, route, operationalPads);
  if (patrol !== undefined) gradePatrolRoad(world, seed, patrol.road);
  if (connectedRoads !== undefined) {
    paintHelipad(world, spawn, true);
    paintHelipad(world, extraction, false);
  }

  const occupiedStructureCells = new Set<string>();
  const placements = [
    placeHollowBuilding(
      world,
      occupiedStructureCells,
      'service-shelter',
      serviceShelter,
      7,
      5,
      2,
      METAL,
      CONCRETE,
    ),
    placeHollowBuilding(
      world,
      occupiedStructureCells,
      'bunker-redoubt',
      bunkerCenter,
      9,
      7,
      3,
      CONCRETE,
      CONCRETE,
    ),
    placeHollowBuilding(
      world,
      occupiedStructureCells,
      'warehouse-hammer',
      warehouseCenter,
      11,
      8,
      4,
      CONCRETE,
      METAL,
    ),
    placeWatchTower(world, occupiedStructureCells, 'watchtower-kite', towerCenter),
    placeLowWall(world, occupiedStructureCells, 'checkpoint-wall', wallCenter, contentRandom.boolean()),
  ];
  const perimeterStructures =
    connectedRoads === undefined ? [] : placePerimeterFence(world, occupiedStructureCells, warehouseCenter);
  const structures = [...placements.map(({ definition }) => definition), ...perimeterStructures];

  const threatPoints = [
    { id: 'turret-north', point: offset(bunkerCenter, 11, 3), armor: 65 },
    { id: 'turret-south', point: offset(warehouseCenter, -12, -2), armor: 75 },
    { id: 'turret-watch', point: offset(towerCenter, 8, -8), armor: 55 },
  ] as const;
  for (const threat of threatPoints) {
    flattenPad(world, threat.point, 2, terrainHeight(seed, threat.point.x, threat.point.z));
  }
  const threats: ThreatDefinition[] = threatPoints.map(({ id, point, armor }) => {
    const radius = 1.25;
    return {
      id,
      position: { x: point.x + 0.5, y: ground(world, point) + radius, z: point.z + 0.5 },
      radius,
      armor,
    };
  });
  if (patrol !== undefined) {
    const initial = patrol.waypoints[0]!;
    const supportHeight = surfaceHeight(world, initial.x, initial.z);
    if (supportHeight === undefined) throw new Error('Generated patrol road lacks initial support.');
    threats.push({
      id: 'patrol-scout',
      position: { x: initial.x, y: supportHeight + PATROL_RADIUS, z: initial.z },
      radius: PATROL_RADIUS,
      armor: 45,
      patrol: {
        kind: 'scout-loop',
        waypoints: patrol.waypoints.map(({ x, z }) => ({ x, z })),
        speedPerTick: PATROL_SPEED_PER_TICK,
      },
    });
  }
  const supplies: SupplyDefinition[] = [
    makeSupply(world, 'supply-forward', forwardSupply, {
      armor: 30,
      cannonAmmo: 160,
      rockets: 4,
      fuelTicks: 3_600,
    }),
    makeSupply(world, 'supply-deep', deepSupply, {
      armor: 45,
      cannonAmmo: 220,
      rockets: 6,
      fuelTicks: 5_400,
    }),
  ];

  const pickupPosition = groundPosition(world, pickup);
  const secondaryObjective: MissionObjective = contentRandom.boolean()
    ? {
        id: 'rescue-surveyor',
        type: 'rescue',
        personId: 'surveyor-one',
        pickupPosition,
      }
    : {
        id: 'retrieve-field-codes',
        type: 'retrieve',
        itemId: 'field-code-case',
        pickupPosition,
      };
  const objectives: [MissionObjective, ...MissionObjective[]] = [
    {
      id: 'silence-air-defense',
      type: 'destroy',
      targetIds: [...targetIds],
      requiredCount: 2,
    },
    secondaryObjective,
  ];
  const spawnGround = ground(world, spawn);
  const extractionPosition = groundPosition(world, extraction);
  const mission: MissionDefinition = {
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: missionId,
    source: {
      type: 'seeded',
      generatorId: GENERATOR_ID,
      generatorVersion: version,
    },
    seed,
    biome: 'desert',
    worldSize: {
      x: world.dimensions.x * world.voxelSize,
      y: world.dimensions.y * world.voxelSize,
      z: world.dimensions.z * world.voxelSize,
    },
    spawnPosition: { x: spawn.x + 0.5, y: spawnGround + NORMAL_CLEARANCE, z: spawn.z + 0.5 },
    extractionPosition,
    objectives,
  };
  const combat: CombatDefinition = {
    playerId: 'pilot-one',
    flightSpawn: {
      playerId: 'pilot-one',
      position: mission.spawnPosition,
      yawRadians: Math.PI / 4,
      aimRadians: Math.PI / 4,
      tick: 0,
    },
    resources: {
      armor: 100,
      fuelTicks: SIMULATION_TICKS_PER_SECOND * 60 * 6,
      cannonAmmo: 500,
      rockets: 16,
    },
    resourceCapacities: {
      armor: 100,
      fuelTicks: SIMULATION_TICKS_PER_SECOND * 60 * 8,
      cannonAmmo: 700,
      rockets: 24,
    },
    threats,
    supplies,
  };
  const landmarks: GeneratedLandmark[] = [
    landmark(world, 'pilot-spawn', 'spawn', spawn, 7),
    landmark(world, 'sortie-extraction', 'extraction', extraction, 7),
    {
      ...landmark(
        world,
        secondaryObjective.type === 'rescue' ? secondaryObjective.personId : secondaryObjective.itemId,
        'objective',
        pickup,
        6,
      ),
      objectiveId: secondaryObjective.id,
    },
    ...placements.map(({ definition, center, radius }) =>
      landmark(world, definition.id, 'structure', center, radius),
    ),
    ...threats.map((threat) => ({
      id: threat.id,
      kind: 'threat' as const,
      position: { ...threat.position },
      radius: threat.radius,
    })),
    ...supplies.map((supply) => ({
      id: supply.id,
      kind: 'supply' as const,
      position: { ...supply.position },
      radius: supply.radius,
    })),
  ];
  return { mission, world, structures, combat, materials: MATERIALS, landmarks };
}

/** Adds a low, stepped landmark with a wide fly-through gap while retaining voxel authority. */
function paintRockRidge(world: VoxelWorld): void {
  const edits: VoxelEdit[] = [];
  for (const [minimumX, maximumX, rising] of [
    [46, 59, true],
    [72, 85, false],
  ] as const) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      const progress = rising ? x - minimumX : maximumX - x;
      const top = Math.min(12, 9 + Math.floor(progress / 4));
      for (let z = 51; z <= 53; z += 1) {
        const bottom = surfaceHeight(world, x + 0.5, z + 0.5) ?? 0;
        for (let y = bottom; y < top; y += 1) {
          edits.push({ coordinate: { x, y, z }, materialId: ROCK });
        }
      }
    }
  }
  world.applyEdits(edits);
}

function paintExpandedRockRidge(world: VoxelWorld, worldSize: ExpandedWorldSize): void {
  const landscapeScale = worldSize / EXPANDED_WORLD_SIZE;
  const edits: VoxelEdit[] = [];
  for (const [minimumX, maximumX, rising] of [
    [97 * landscapeScale, 119 * landscapeScale, true],
    [143 * landscapeScale, 165 * landscapeScale, false],
  ] as const) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      const progress = rising ? x - minimumX : maximumX - x;
      const top = Math.min(12, 9 + Math.floor(progress / (7 * landscapeScale)));
      for (let z = 105 * landscapeScale; z <= 109 * landscapeScale; z += 1) {
        const bottom = surfaceHeight(world, x + 0.5, z + 0.5) ?? 0;
        for (let y = bottom; y < top; y += 1) edits.push({ coordinate: { x, y, z }, materialId: ROCK });
      }
    }
  }
  world.applyEdits(edits);
}

function paintHelipad(world: VoxelWorld, center: Point2, marked: boolean): void {
  const top = ground(world, center) - 1;
  const edits: VoxelEdit[] = [];
  for (let z = -5; z <= 5; z += 1) {
    for (let x = -5; x <= 5; x += 1) {
      if (Math.hypot(x, z) > 5.4) continue;
      const helipadMark =
        marked && ((Math.abs(x) === 2 && Math.abs(z) <= 3) || (z === 0 && Math.abs(x) <= 2));
      const rim = Math.hypot(x, z) > 4.3;
      edits.push({
        coordinate: { x: center.x + x, y: top, z: center.z + z },
        materialId: helipadMark || rim ? METAL : CONCRETE,
      });
    }
  }
  world.applyEdits(edits);
}

function paintTrack(world: VoxelWorld, start: Point2, end: Point2): void {
  const steps = Math.max(Math.abs(end.x - start.x), Math.abs(end.z - start.z));
  const edits: VoxelEdit[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const fraction = step / Math.max(steps, 1);
    const x = Math.round(start.x + (end.x - start.x) * fraction);
    const z = Math.round(start.z + (end.z - start.z) * fraction);
    if (Math.hypot(x - start.x, z - start.z) < 6 || Math.hypot(x - end.x, z - end.z) < 6) continue;
    // Two narrow tire tracks conform to the stepped terrain without changing altitude.
    const alongX = Math.abs(end.x - start.x) >= Math.abs(end.z - start.z);
    for (const offset of [-1, 1]) {
      const trackX = alongX ? x : x + offset;
      const trackZ = alongX ? z + offset : z;
      const y = ground(world, { x: trackX, z: trackZ }) - 1;
      edits.push({ coordinate: { x: trackX, y, z: trackZ }, materialId: ROCK });
    }
  }
  world.applyEdits(edits);
}

function createPatrolAssembly(seed: number, road: PatrolRoad): PatrolAssembly {
  const random = new SeededRandom((seed ^ 0xa53c_91e7) >>> 0);
  const first = random.integer(0, road.waypoints.length - 1);
  const direction = random.boolean() ? 1 : -1;
  const waypoints = Array.from({ length: road.waypoints.length }, (_, offsetValue) => {
    const index = (first + direction * offsetValue + road.waypoints.length) % road.waypoints.length;
    const waypoint = road.waypoints[index]!;
    return { x: waypoint.x, z: waypoint.z };
  });
  return { road, waypoints };
}

/** Grades only the scout's swept rectangular corridor; its enclosed terrain remains untouched. */
function gradePatrolRoad(world: VoxelWorld, seed: number, road: PatrolRoad): void {
  const elevation = terrainHeight(seed, road.elevationPoint.x, road.elevationPoint.z);
  const minimumX = Math.floor(Math.min(...road.waypoints.map(({ x }) => x)) - PATROL_ROAD_RADIUS);
  const maximumX = Math.floor(Math.max(...road.waypoints.map(({ x }) => x)) + PATROL_ROAD_RADIUS);
  const minimumZ = Math.floor(Math.min(...road.waypoints.map(({ z }) => z)) - PATROL_ROAD_RADIUS);
  const maximumZ = Math.floor(Math.max(...road.waypoints.map(({ z }) => z)) + PATROL_ROAD_RADIUS);
  const edits: VoxelEdit[] = [];

  for (let z = minimumZ; z <= maximumZ; z += 1) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      const center = { x: x + 0.5, z: z + 0.5 };
      if (distanceToLoop(center, road.waypoints) > PATROL_ROAD_RADIUS) continue;
      for (let y = 0; y < WORLD_HEIGHT; y += 1) {
        // A darker rock surface reads as a maintained desert road while remaining destructible.
        const materialId = y < elevation ? (y === elevation - 1 ? ROCK : SAND) : 0;
        edits.push({ coordinate: { x, y, z }, materialId });
      }
    }
  }
  world.applyEdits(edits);
}

const CONNECTED_ROAD_RADIUS = 3.25;

function gradeConnectedRoad(
  world: VoxelWorld,
  route: readonly Point2[],
  protectedPads: readonly (readonly [Point2, number])[],
): void {
  for (let index = 0; index < route.length - 1; index += 1) {
    gradeConnectedRoadSegment(world, route[index]!, route[index + 1]!, protectedPads);
  }
}

function gradeConnectedRoadSegment(
  world: VoxelWorld,
  start: Point2,
  end: Point2,
  protectedPads: readonly (readonly [Point2, number])[],
): void {
  const startElevation = ground(world, start);
  const endElevation = ground(world, end);
  const minimumX = Math.floor(Math.min(start.x, end.x) - CONNECTED_ROAD_RADIUS);
  const maximumX = Math.ceil(Math.max(start.x, end.x) + CONNECTED_ROAD_RADIUS);
  const minimumZ = Math.floor(Math.min(start.z, end.z) - CONNECTED_ROAD_RADIUS);
  const maximumZ = Math.ceil(Math.max(start.z, end.z) + CONNECTED_ROAD_RADIUS);
  const edits: VoxelEdit[] = [];
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  for (let z = minimumZ; z <= maximumZ; z += 1) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      const point = { x: x + 0.5, z: z + 0.5 };
      if (distanceToSegment(point, start, end) > CONNECTED_ROAD_RADIUS) continue;
      if (
        protectedPads.some(([center, radius]) => Math.hypot(point.x - center.x, point.z - center.z) <= radius)
      ) {
        continue;
      }
      const progress =
        lengthSquared === 0
          ? 0
          : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared));
      const elevation = Math.round(startElevation + (endElevation - startElevation) * progress);
      for (let y = 0; y < world.dimensions.y; y += 1) {
        edits.push({
          coordinate: { x, y, z },
          materialId: y < elevation ? (y === elevation - 1 ? ROCK : SAND) : 0,
        });
      }
    }
  }
  world.applyEdits(edits);
}

function distanceToLoop(point: Point2, waypoints: readonly Point2[]): number {
  let minimum = Number.POSITIVE_INFINITY;
  for (let index = 0; index < waypoints.length; index += 1) {
    minimum = Math.min(
      minimum,
      distanceToSegment(point, waypoints[index]!, waypoints[(index + 1) % waypoints.length]!),
    );
  }
  return minimum;
}

function distanceToSegment(point: Point2, start: Point2, end: Point2): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  const ratio = Math.max(
    0,
    Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared),
  );
  return Math.hypot(point.x - (start.x + dx * ratio), point.z - (start.z + dz * ratio));
}

function terrainHeight(seed: number, x: number, z: number): number {
  const detail = coordinateNoise(seed, x >> 2, z >> 2);
  return Math.round(terrainHeightValue(seed, x, z, detail));
}

function fineTerrainColumn(seed: number, fineX: number, fineZ: number, voxelSize: 0.5 | 0.25): number {
  const x = (fineX + 0.5) * voxelSize;
  const z = (fineZ + 0.5) * voxelSize;
  const detail = fineDetailNoise(seed, x, z);
  const height = Math.round(terrainHeightValue(seed, x, z, detail) / voxelSize);
  return height * voxelSize >= 8 && detail > 0.63 ? height | TERRAIN_HEIGHTFIELD_NO_CAP : height;
}

function fineDetailNoise(seed: number, x: number, z: number): number {
  const detailX = x / 4;
  const detailZ = z / 4;
  const minimumX = Math.floor(detailX);
  const minimumZ = Math.floor(detailZ);
  const fractionX = detailX - minimumX;
  const fractionZ = detailZ - minimumZ;
  const north = interpolate(
    coordinateNoise(seed, minimumX, minimumZ),
    coordinateNoise(seed, minimumX + 1, minimumZ),
    fractionX,
  );
  const south = interpolate(
    coordinateNoise(seed, minimumX, minimumZ + 1),
    coordinateNoise(seed, minimumX + 1, minimumZ + 1),
    fractionX,
  );
  return interpolate(north, south, fractionZ);
}

function terrainHeightValue(seed: number, x: number, z: number, detailNoise: number): number {
  const phase = ((seed >>> 0) / 0x1_0000_0000) * Math.PI * 2;
  const broad = Math.sin(x * 0.075 + phase) * 1.4 + Math.cos(z * 0.064 - phase * 0.7) * 1.2;
  const cross = Math.sin((x + z) * 0.041 + phase * 1.7) * 0.8;
  const detail = (detailNoise - 0.5) * 1.4;
  return Math.max(3, Math.min(9, 5.5 + broad + cross + detail));
}

function interpolate(start: number, end: number, fraction: number): number {
  return start + (end - start) * fraction;
}

function flattenPad(world: VoxelWorld, center: Point2, radius: number, height: number): void {
  const edits: VoxelEdit[] = [];
  for (let z = center.z - radius; z <= center.z + radius; z += 1) {
    for (let x = center.x - radius; x <= center.x + radius; x += 1) {
      for (let y = 0; y < WORLD_HEIGHT; y += 1) {
        edits.push({ coordinate: { x, y, z }, materialId: y < height ? (y < height - 2 ? ROCK : SAND) : 0 });
      }
    }
  }
  world.applyEdits(edits);
}

function placeHollowBuilding(
  world: VoxelWorld,
  occupied: Set<string>,
  id: string,
  center: Point2,
  width: number,
  depth: number,
  wallHeight: number,
  wallMaterial: number,
  roofMaterial: number,
): StructurePlacement {
  const minX = center.x - Math.floor(width / 2);
  const minZ = center.z - Math.floor(depth / 2);
  const maxX = minX + width - 1;
  const maxZ = minZ + depth - 1;
  const baseY = ground(world, center);
  const cells: VoxelCoordinate[] = [];
  const edits: VoxelEdit[] = [];
  const doorX = center.x;
  for (let y = baseY; y < baseY + wallHeight; y += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const wall = x === minX || x === maxX || z === minZ || z === maxZ;
        const door = z === minZ && (x === doorX || x === doorX + 1) && y < baseY + 2;
        if (wall && !door) addStructureCell(cells, edits, occupied, { x, y, z }, wallMaterial);
      }
    }
  }
  for (let z = minZ; z <= maxZ; z += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      addStructureCell(cells, edits, occupied, { x, y: baseY + wallHeight, z }, roofMaterial);
    }
  }
  world.applyEdits(edits);
  return { definition: { id, cells }, center, radius: Math.ceil(Math.hypot(width, depth) / 2) };
}

function placeWatchTower(
  world: VoxelWorld,
  occupied: Set<string>,
  id: string,
  center: Point2,
): StructurePlacement {
  const baseY = ground(world, center);
  const platformY = baseY + 6;
  const cells: VoxelCoordinate[] = [];
  const edits: VoxelEdit[] = [];
  for (const x of [center.x - 2, center.x + 2]) {
    for (const z of [center.z - 2, center.z + 2]) {
      for (let y = baseY; y < platformY; y += 1) {
        addStructureCell(cells, edits, occupied, { x, y, z }, METAL);
      }
    }
  }
  for (let z = center.z - 2; z <= center.z + 2; z += 1) {
    for (let x = center.x - 2; x <= center.x + 2; x += 1) {
      addStructureCell(cells, edits, occupied, { x, y: platformY, z }, CONCRETE);
    }
  }
  world.applyEdits(edits);
  return { definition: { id, cells }, center, radius: 4 };
}

function placeLowWall(
  world: VoxelWorld,
  occupied: Set<string>,
  id: string,
  center: Point2,
  alongX: boolean,
): StructurePlacement {
  const baseY = ground(world, center);
  const cells: VoxelCoordinate[] = [];
  const edits: VoxelEdit[] = [];
  for (let offsetValue = -6; offsetValue <= 6; offsetValue += 1) {
    for (let y = baseY; y < baseY + 2; y += 1) {
      const coordinate = alongX
        ? { x: center.x + offsetValue, y, z: center.z }
        : { x: center.x, y, z: center.z + offsetValue };
      addStructureCell(cells, edits, occupied, coordinate, CONCRETE);
    }
  }
  world.applyEdits(edits);
  return { definition: { id, cells }, center, radius: 7 };
}

function placePerimeterFence(
  world: VoxelWorld,
  occupied: Set<string>,
  center: Point2,
): StructureDefinition[] {
  const radius = 16;
  const gateHalfWidth = 4;
  const panelLength = 4;
  const definitions: StructureDefinition[] = [];
  let panelIndex = 0;
  const addSide = (alongX: boolean, fixed: number): void => {
    const edgeInset = alongX ? 0 : 1;
    const ranges = [
      [-radius + edgeInset, -gateHalfWidth - 1],
      [gateHalfWidth + 1, radius - edgeInset],
    ] as const;
    for (const [minimumOffset, maximumOffset] of ranges) {
      for (let offsetValue = minimumOffset; offsetValue <= maximumOffset; offsetValue += panelLength) {
        const currentLength = Math.min(panelLength, maximumOffset - offsetValue + 1);
        const cells: VoxelCoordinate[] = [];
        const edits: VoxelEdit[] = [];
        for (let offset = 0; offset < currentLength; offset += 1) {
          const x = alongX ? center.x + offsetValue + offset : center.x + fixed;
          const z = alongX ? center.z + fixed : center.z + offsetValue + offset;
          const baseY = ground(world, { x, z });
          const post = offset === 0 || offset === currentLength - 1;
          for (let y = 0; y < (post ? 3 : 2); y += 1) {
            addStructureCell(cells, edits, occupied, { x, y: baseY + y, z }, post ? CONCRETE : METAL);
          }
        }
        world.applyEdits(edits);
        definitions.push({ id: `perimeter-fence-${panelIndex.toString().padStart(2, '0')}`, cells });
        panelIndex += 1;
      }
    }
  };
  addSide(true, -radius);
  addSide(true, radius);
  addSide(false, -radius);
  addSide(false, radius);
  return definitions;
}

function addStructureCell(
  cells: VoxelCoordinate[],
  edits: VoxelEdit[],
  occupied: Set<string>,
  coordinate: VoxelCoordinate,
  materialId: number,
): void {
  const key = `${coordinate.x},${coordinate.y},${coordinate.z}`;
  if (occupied.has(key)) throw new Error(`Generated overlapping structure cell ${key}.`);
  occupied.add(key);
  cells.push(coordinate);
  edits.push({ coordinate, materialId });
}

function makeSupply(
  world: VoxelWorld,
  id: string,
  point: Point2,
  resources: SupplyDefinition['resources'],
): SupplyDefinition {
  return {
    id,
    position: { x: point.x + 0.5, y: ground(world, point) + HOVER_CLEARANCE, z: point.z + 0.5 },
    radius: 5,
    interactionTicks: SIMULATION_TICKS_PER_SECOND,
    resources,
  };
}

function landmark(
  world: VoxelWorld,
  id: string,
  kind: GeneratedLandmark['kind'],
  point: Point2,
  radius: number,
): GeneratedLandmark {
  return { id, kind, position: groundPosition(world, point), radius };
}

function groundPosition(world: VoxelWorld, point: Point2): WorldVector3 {
  return { x: point.x + 0.5, y: ground(world, point), z: point.z + 0.5 };
}

function ground(world: VoxelWorld, point: Point2): number {
  const height = surfaceHeight(world, point.x + 0.5, point.z + 0.5);
  if (height === undefined) throw new Error(`Generated empty ground at ${point.x},${point.z}.`);
  return height;
}

function jitter(random: SeededRandom, center: Point2, radius: number): Point2 {
  return { x: center.x + random.integer(-radius, radius), z: center.z + random.integer(-radius, radius) };
}

function offset(point: Point2, x: number, z: number): Point2 {
  return { x: point.x + x, z: point.z + z };
}
