import {
  CURRENT_SAVE_FORMAT_VERSION,
  LEGACY_SAVE_FORMAT_VERSION,
  SIMULATION_TICKS_PER_SECOND,
  type Difficulty,
  type VehicleHitBoxes,
} from '@voxel-strike/contracts';
import {
  AERIAL_THREAT_CONFIG,
  COLLISION_DAMAGE_CONFIG,
  COLLISION_FLIGHT_CONFIG,
  STABILIZED_COLLISION_FLIGHT_CONFIG,
  INERTIAL_FLIGHT_CONFIG,
  type CombatConfig,
  type FlightConfig,
  type MissionConfig,
  type ThreatAttackConfig,
  type ThreatAttackProfileId,
} from '@voxel-strike/simulation';
import {
  ARCTIC_FINE_GENERATOR_VERSION,
  ARCTIC_EXTRA_FINE_GENERATOR_VERSION,
  AERIAL_EXTRA_FINE_GENERATOR_VERSION,
  AERIAL_FINE_GENERATOR_VERSION,
  ARMOR_FINE_GENERATOR_VERSION,
  ARMOR_EXTRA_FINE_GENERATOR_VERSION,
  CAMP_FINE_GENERATOR_VERSION,
  CAMP_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  HOSTILE_FINE_GENERATOR_VERSION,
  HOSTILE_EXTRA_FINE_GENERATOR_VERSION,
  GROUND_EXTRA_FINE_GENERATOR_VERSION,
  GROUND_FINE_GENERATOR_VERSION,
  STRATEGIC_FINE_GENERATOR_VERSION,
  STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
  GENERATOR_ID,
  GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  LATEST_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  PATROL_GENERATOR_VERSION,
  RIDGE_GENERATOR_VERSION,
  HALF_RESOLUTION_GENERATOR_VERSION,
  DETAIL_HALF_GENERATOR_VERSION,
  DETAIL_QUARTER_GENERATOR_VERSION,
  QUARTER_RESOLUTION_GENERATOR_VERSION,
  VARIED_GENERATOR_VERSION,
  isExpandedGenerator,
  isCargoGenerator,
  isAirfieldResponseGenerator,
  isCheckpointInfrastructureGenerator,
  isWideHoverPadsGenerator,
  isStrategicBatteryGenerator,
  isExpandedWideHoverPadsGenerator,
  isExpandedForestWideHoverPadsGenerator,
  isExpandedDesertExtraFineWideHoverPadsGenerator,
  isExpandedForestExtraFineWideHoverPadsGenerator,
  isAmmoDropGenerator,
  isCountermeasuresGenerator,
  isFieldObjectivesGenerator,
  isStructureObjectivesGenerator,
  isRecoveryObjectivesGenerator,
  isReconObjectivesGenerator,
  isDefenseObjectivesGenerator,
  isSceneryFireGenerator,
  isLargeBattlefieldGenerator,
  isLargeOperationsGenerator,
  isSortieGeneratorVersion,
  isForestGenerator,
  isArcticGenerator,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import { enemyHelicopterVariant } from './enemy-aircraft.js';
import { helicopterHitBoxes } from './helicopter-hit-boxes.js';
import { GROUND_HIT_VOLUMES, type GroundHitVolumes } from './model-hit-volumes.js';
import { hostileWeaponProfiles, recalibratedHostileWeaponProfiles } from './hostile-weapon-tuning.js';
import type { MissileAmmunition, SortieResourceBudget } from './sortie-resource-budget.js';
import { APACHE_MUZZLES } from './weapon-muzzles.js';

export { LEGACY_SAVE_FORMAT_VERSION, CURRENT_SAVE_FORMAT_VERSION };
export const LEGACY_SORTIE_RULES_VERSION = '1.0.0';
export const VARIED_SORTIE_RULES_VERSION = '1.1.0';
export const PATROL_SORTIE_RULES_VERSION = '1.2.0';
export const INERTIAL_SORTIE_RULES_VERSION = '1.3.0';
export const COLLISION_SORTIE_RULES_VERSION = '1.4.0';
export const AERIAL_SORTIE_RULES_VERSION = '1.5.0';
export const GROUND_SORTIE_RULES_VERSION = '1.6.0';
export const STRATEGIC_SORTIE_RULES_VERSION = '1.7.0';
export const ARMOR_SORTIE_RULES_VERSION = '1.8.0';
export const HOSTILE_SORTIE_RULES_VERSION = '1.9.0';
export const STABILIZED_COLLISION_SORTIE_RULES_VERSION = '1.10.0';
export const CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION = '1.11.0';
export const EXPLOSIVE_SORTIE_RULES_VERSION = '1.12.0';
export const OPERATIONS_SORTIE_RULES_VERSION = '1.13.0';
export const CONVOY_SORTIE_RULES_VERSION = '1.14.0';
export const LARGE_BATTLEFIELD_SORTIE_RULES_VERSION = '1.15.0';
export const CARGO_SORTIE_RULES_VERSION = '1.16.0';
export const AIRFIELD_RESPONSE_SORTIE_RULES_VERSION = '1.17.0';
export const LARGE_OPERATIONS_SORTIE_RULES_VERSION = '1.18.0';
export const CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION = '1.19.0';
export const WIDE_HOVER_PADS_SORTIE_RULES_VERSION = '1.20.0';
export const STRATEGIC_BATTERY_SORTIE_RULES_VERSION = '1.21.0';
export const EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION = '1.22.0';
export const EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION = '1.23.0';
export const EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION = '1.24.0';
export const EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION = '1.25.0';
export const AMMO_DROP_SORTIE_RULES_VERSION = '1.26.0';
export const SCENERY_FIRE_SORTIE_RULES_VERSION = '1.27.0';
export const COUNTERMEASURES_SORTIE_RULES_VERSION = '1.28.0';
export const FIELD_OBJECTIVES_SORTIE_RULES_VERSION = '1.29.0';
export const STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION = '1.30.0';
export const RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION = '1.31.0';
export const RECON_OBJECTIVES_SORTIE_RULES_VERSION = '1.32.0';
export const DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION = '1.33.0';
export const MISSILE_SORTIE_RULES_VERSION = '1.34.0';
export const INDEPENDENT_AMMO_SORTIE_RULES_VERSION = '1.35.0';
export const AIRCRAFT_HIT_SORTIE_RULES_VERSION = '1.36.0';
export const MODEL_HIT_SORTIE_RULES_VERSION = '1.37.0';
export const COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION = '1.38.0';
export const COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION = '1.39.0';
export const COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION = '1.40.0';
export const COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION = '1.41.0';
export const ALIGNED_MORTAR_HIT_SORTIE_RULES_VERSION = '1.42.0';
export const MUZZLE_SORTIE_RULES_VERSION = '1.43.0';
export const LATEST_SORTIE_RULES_VERSION = MUZZLE_SORTIE_RULES_VERSION;
export const DEFAULT_DIFFICULTY: Difficulty = 'standard';
export const DIFFICULTIES = ['relaxed', 'standard', 'veteran'] as const satisfies readonly Difficulty[];

export type SortieSaveFormatVersion = typeof LEGACY_SAVE_FORMAT_VERSION | typeof CURRENT_SAVE_FORMAT_VERSION;
export type SortieRulesVersion =
  | typeof LEGACY_SORTIE_RULES_VERSION
  | typeof VARIED_SORTIE_RULES_VERSION
  | typeof PATROL_SORTIE_RULES_VERSION
  | typeof INERTIAL_SORTIE_RULES_VERSION
  | typeof COLLISION_SORTIE_RULES_VERSION
  | typeof AERIAL_SORTIE_RULES_VERSION
  | typeof GROUND_SORTIE_RULES_VERSION
  | typeof STRATEGIC_SORTIE_RULES_VERSION
  | typeof ARMOR_SORTIE_RULES_VERSION
  | typeof HOSTILE_SORTIE_RULES_VERSION
  | typeof STABILIZED_COLLISION_SORTIE_RULES_VERSION
  | typeof CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION
  | typeof EXPLOSIVE_SORTIE_RULES_VERSION
  | typeof OPERATIONS_SORTIE_RULES_VERSION
  | typeof CONVOY_SORTIE_RULES_VERSION
  | typeof LARGE_BATTLEFIELD_SORTIE_RULES_VERSION
  | typeof CARGO_SORTIE_RULES_VERSION
  | typeof AIRFIELD_RESPONSE_SORTIE_RULES_VERSION
  | typeof LARGE_OPERATIONS_SORTIE_RULES_VERSION
  | typeof CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION
  | typeof WIDE_HOVER_PADS_SORTIE_RULES_VERSION
  | typeof STRATEGIC_BATTERY_SORTIE_RULES_VERSION
  | typeof EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION
  | typeof EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION
  | typeof EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION
  | typeof EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION
  | typeof AMMO_DROP_SORTIE_RULES_VERSION
  | typeof SCENERY_FIRE_SORTIE_RULES_VERSION
  | typeof COUNTERMEASURES_SORTIE_RULES_VERSION
  | typeof FIELD_OBJECTIVES_SORTIE_RULES_VERSION
  | typeof STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION
  | typeof RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION
  | typeof RECON_OBJECTIVES_SORTIE_RULES_VERSION
  | typeof DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION
  | typeof MISSILE_SORTIE_RULES_VERSION
  | typeof INDEPENDENT_AMMO_SORTIE_RULES_VERSION
  | typeof AIRCRAFT_HIT_SORTIE_RULES_VERSION
  | typeof MODEL_HIT_SORTIE_RULES_VERSION
  | typeof COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION
  | typeof COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION
  | typeof COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION
  | typeof COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION
  | typeof ALIGNED_MORTAR_HIT_SORTIE_RULES_VERSION
  | typeof MUZZLE_SORTIE_RULES_VERSION;

const MISSILE_GENERATORS: ReadonlySet<SortieGeneratorVersion> = new Set([
  LATEST_GENERATOR_VERSION,
  LATEST_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  ARCTIC_FINE_GENERATOR_VERSION,
  ARCTIC_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
]);

// Rules 1.36 round the Hind and Havoc rigid vertex radii up to the next hundredth.
// Keep these independent of rendering and preserve the original Ka-50 sphere.
const AIRCRAFT_HIT_RADII = { 'mi-24': 2.43, 'mi-28': 2.42, 'ka-50': 2.25 } as const;

const MISSILE_AMMUNITION_BY_DIFFICULTY = deepFreeze({
  relaxed: { airToAirMissiles: 8, airToGroundMissiles: 12, rockets: 32, cannonAmmo: 640 },
  standard: { airToAirMissiles: 7, airToGroundMissiles: 10, rockets: 28, cannonAmmo: 480 },
  veteran: { airToAirMissiles: 6, airToGroundMissiles: 8, rockets: 24, cannonAmmo: 360 },
} satisfies Record<Difficulty, MissileAmmunition>);

export interface SortieRuntimeDescriptor {
  readonly saveFormatVersion: SortieSaveFormatVersion;
  readonly seed: number;
  readonly generatorId: typeof GENERATOR_ID;
  readonly generatorVersion: SortieGeneratorVersion;
  readonly rulesVersion: SortieRulesVersion;
  readonly difficulty: Difficulty;
}

export interface SortieRules {
  readonly descriptor: SortieRuntimeDescriptor;
  readonly combat: Readonly<CombatConfig>;
  readonly mission: Readonly<MissionConfig>;
  readonly resourceBudget?: Readonly<SortieResourceBudget>;
  readonly missileAmmunition?: MissileAmmunition;
  readonly aircraftHitRadius?: number;
  readonly aircraftHitBoxes?: Readonly<VehicleHitBoxes>;
  readonly groundHitVolumes?: GroundHitVolumes;
  readonly compoundGroundHits?: boolean;
  readonly compoundInfantryHits?: boolean;
  readonly mortarHitProfile?: 'original' | 'aligned';
}

const LEGACY_FLIGHT_CONFIG: Readonly<FlightConfig> = deepFreeze({
  maxHorizontalSpeed: 24,
  horizontalAcceleration: 18,
  horizontalBraking: 12,
  hoverMaxHorizontalSpeed: 4,
  hoverHorizontalAcceleration: 30,
  yawRateRadiansPerSecond: Math.PI * 1.5,
  normalClearance: 9,
  hoverClearance: 3.25,
  footprintRadius: 3.75,
  boundaryMargin: 1,
  terrainLookaheadSeconds: 0.75,
  terrainProbeSpacing: 0.5,
  maxClimbSpeed: 10,
  maxDescentSpeed: 6,
  verticalAcceleration: 18,
});

const LEGACY_MISSION_CONFIG: Readonly<MissionConfig> = deepFreeze({
  objectiveInteractionTicks: 90,
  extractionInteractionTicks: 90,
  interactionRadius: 5,
  maximumHorizontalSpeed: 1.6,
  maximumVerticalSpeed: 1,
  maximumClearance: 4.5,
});

const PRESET_THREAT_TUNING: Readonly<
  Record<Difficulty, Pick<CombatConfig['threat'], 'projectileDamage' | 'windupTicks' | 'cooldownTicks'>>
> = deepFreeze({
  relaxed: { projectileDamage: 8, windupTicks: 75, cooldownTicks: 120 },
  standard: { projectileDamage: 12, windupTicks: 45, cooldownTicks: 90 },
  veteran: { projectileDamage: 16, windupTicks: 35, cooldownTicks: 75 },
});

const LEGACY_COMBAT_CONFIG = createCombatConfig({ projectileDamage: 12, windupTicks: 45, cooldownTicks: 90 });

const COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => [difficulty, createCombatConfig(PRESET_THREAT_TUNING[difficulty])]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const INERTIAL_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => [
      difficulty,
      createCombatConfig(PRESET_THREAT_TUNING[difficulty], INERTIAL_FLIGHT_CONFIG),
    ]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const COLLISION_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => [
      difficulty,
      deepFreeze({
        ...INERTIAL_COMBAT_BY_DIFFICULTY[difficulty],
        flight: COLLISION_FLIGHT_CONFIG,
        collisionDamage: COLLISION_DAMAGE_CONFIG,
      }),
    ]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const AERIAL_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => [
      difficulty,
      deepFreeze({
        ...COLLISION_COMBAT_BY_DIFFICULTY[difficulty],
        aerial: AERIAL_THREAT_CONFIG,
      }),
    ]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const GROUND_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => {
      const base = AERIAL_COMBAT_BY_DIFFICULTY[difficulty];
      return [difficulty, deepFreeze({ ...base, threatProfiles: groundThreatProfiles(base.threat) })];
    }),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const STRATEGIC_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => {
      const ground = GROUND_COMBAT_BY_DIFFICULTY[difficulty];
      const base = ground.threat;
      return [
        difficulty,
        deepFreeze({
          ...ground,
          threatProfiles: {
            ...ground.threatProfiles,
            'strategic-defense': {
              detectionRange: 60,
              windupTicks: base.windupTicks + 20,
              cooldownTicks: Math.ceil(base.cooldownTicks * 1.35),
              projectileSpeedPerTick: 0.52,
              projectileLifetimeTicks: base.projectileLifetimeTicks,
              projectileDamage: Math.round(base.projectileDamage * 1.15),
            },
          },
        }),
      ];
    }),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const ARMOR_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => [
      difficulty,
      deepFreeze({
        ...STRATEGIC_COMBAT_BY_DIFFICULTY[difficulty],
        playerDamageByProtection: {
          unarmored: { cannon: 24, directRocket: 70 },
          light: { cannon: 12, directRocket: 70 },
          heavy: { cannon: 3, directRocket: 70 },
          aircraft: { cannon: 18, directRocket: 70 },
        },
      }),
    ]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const HOSTILE_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => [
      difficulty,
      deepFreeze({
        ...ARMOR_COMBAT_BY_DIFFICULTY[difficulty],
        hostileWeapons: hostileWeaponProfiles(difficulty),
      }),
    ]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const STABILIZED_COLLISION_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => [
      difficulty,
      deepFreeze({
        ...HOSTILE_COMBAT_BY_DIFFICULTY[difficulty],
        flight: STABILIZED_COLLISION_FLIGHT_CONFIG,
      }),
    ]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const CALIBRATED_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => {
      const established = STABILIZED_COLLISION_COMBAT_BY_DIFFICULTY[difficulty];
      return difficulty === 'relaxed'
        ? [difficulty, established]
        : [
            difficulty,
            deepFreeze({
              ...established,
              hostileWeapons: recalibratedHostileWeaponProfiles(difficulty),
            }),
          ];
    }),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const EXPLOSIVE_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => [
      difficulty,
      deepFreeze({
        ...CALIBRATED_COMBAT_BY_DIFFICULTY[difficulty],
        explosives: {
          minimumDetonationIntervalTicks: 8,
          profiles: {
            'fuel-tank': {
              ignitionLossPercent: 20,
              ignitionDelayTicks: 60,
              blastRadius: 6,
              blastStrength: 1,
              maximumDamage: 110,
            },
            'ammunition-store': {
              ignitionLossPercent: 25,
              ignitionDelayTicks: 30,
              blastRadius: 6.5,
              blastStrength: 1,
              maximumDamage: 150,
            },
          },
        },
      }),
    ]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const AMMO_DROP_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => {
      const delivery = {
        relaxed: { cooldownTicks: 24 * SIMULATION_TICKS_PER_SECOND, deliveries: 4 },
        standard: { cooldownTicks: 30 * SIMULATION_TICKS_PER_SECOND, deliveries: 3 },
        veteran: { cooldownTicks: 40 * SIMULATION_TICKS_PER_SECOND, deliveries: 2 },
      }[difficulty];
      return [
        difficulty,
        deepFreeze({
          ...EXPLOSIVE_COMBAT_BY_DIFFICULTY[difficulty],
          ammoDrop: {
            initialDelayTicks: 3 * SIMULATION_TICKS_PER_SECOND,
            descentTicks: 4 * SIMULATION_TICKS_PER_SECOND,
            retryTicks: 3 * SIMULATION_TICKS_PER_SECOND,
            ...delivery,
          },
        }),
      ];
    }),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const SCENERY_FIRE_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty) => [
      difficulty,
      deepFreeze({
        ...EXPLOSIVE_COMBAT_BY_DIFFICULTY[difficulty],
        sceneryFire: { durationTicks: 10 * SIMULATION_TICKS_PER_SECOND, maximumActive: 12 },
      }),
    ]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const COUNTERMEASURE_TUNING = deepFreeze({
  initialCharges: 3,
  maxCharges: 3,
  cooldownTicks: 4 * SIMULATION_TICKS_PER_SECOND,
  durationTicks: 144,
  attractionRadius: 42,
  warningRadius: 42,
  supplyCharges: { 'supply-forward': 1, 'supply-deep': 1 },
});

const COUNTERMEASURES_COMBAT_BY_DIFFICULTY = Object.freeze(
  Object.fromEntries(
    DIFFICULTIES.map((difficulty): [Difficulty, Readonly<CombatConfig>] => [
      difficulty,
      deepFreeze({
        ...AMMO_DROP_COMBAT_BY_DIFFICULTY[difficulty],
        countermeasures: COUNTERMEASURE_TUNING,
      }),
    ]),
  ) as Record<Difficulty, Readonly<CombatConfig>>,
);

const CALIBRATED_RESOURCE_BUDGETS: Readonly<Partial<Record<Difficulty, SortieResourceBudget>>> = deepFreeze({
  standard: {
    initial: { armor: 100, fuelTicks: 10_800, cannonAmmo: 120, rockets: 6 },
    capacities: { armor: 100, fuelTicks: 14_400, cannonAmmo: 180, rockets: 10 },
    supplies: {
      'supply-forward': { armor: 20, fuelTicks: 1_800, cannonAmmo: 50, rockets: 2 },
      'supply-deep': { armor: 30, fuelTicks: 2_700, cannonAmmo: 70, rockets: 3 },
    },
  },
  veteran: {
    initial: { armor: 100, fuelTicks: 9_000, cannonAmmo: 90, rockets: 4 },
    capacities: { armor: 100, fuelTicks: 10_800, cannonAmmo: 140, rockets: 8 },
    supplies: {
      'supply-forward': { armor: 15, fuelTicks: 1_200, cannonAmmo: 40, rockets: 1 },
      'supply-deep': { armor: 25, fuelTicks: 1_800, cannonAmmo: 60, rockets: 2 },
    },
  },
});

const OPERATIONS_RESOURCE_BUDGETS: Readonly<Partial<Record<Difficulty, SortieResourceBudget>>> = deepFreeze({
  standard: {
    ...CALIBRATED_RESOURCE_BUDGETS.standard!,
    initial: { armor: 100, fuelTicks: 9_000, cannonAmmo: 90, rockets: 4 },
  },
  veteran: {
    ...CALIBRATED_RESOURCE_BUDGETS.veteran!,
    initial: { armor: 100, fuelTicks: 7_800, cannonAmmo: 70, rockets: 3 },
  },
});

const LARGE_BATTLEFIELD_RESOURCE_BUDGETS: Readonly<Partial<Record<Difficulty, SortieResourceBudget>>> =
  deepFreeze({
    standard: {
      ...CALIBRATED_RESOURCE_BUDGETS.standard!,
      initial: { armor: 100, fuelTicks: 13_200, cannonAmmo: 90, rockets: 4 },
      capacities: { ...CALIBRATED_RESOURCE_BUDGETS.standard!.capacities, fuelTicks: 18_000 },
    },
    veteran: {
      ...CALIBRATED_RESOURCE_BUDGETS.veteran!,
      initial: { armor: 100, fuelTicks: 11_400, cannonAmmo: 70, rockets: 3 },
      capacities: { ...CALIBRATED_RESOURCE_BUDGETS.veteran!.capacities, fuelTicks: 15_000 },
    },
  });

/** Fictional arcade profiles keep sustained damage within the earlier difficulty budget. */
function groundThreatProfiles(
  base: Readonly<CombatConfig['threat']>,
): Readonly<Partial<Record<ThreatAttackProfileId, Readonly<ThreatAttackConfig>>>> {
  return deepFreeze({
    infantry: {
      detectionRange: 36,
      windupTicks: Math.ceil(base.windupTicks * 1.25),
      cooldownTicks: Math.ceil(base.cooldownTicks * 1.4),
      projectileSpeedPerTick: 0.48,
      projectileLifetimeTicks: base.projectileLifetimeTicks,
      projectileDamage: Math.round(base.projectileDamage * 1.15),
    },
    armored: {
      detectionRange: 42,
      windupTicks: Math.ceil(base.windupTicks * 1.2),
      cooldownTicks: Math.ceil(base.cooldownTicks * 1.4),
      projectileSpeedPerTick: 0.72,
      projectileLifetimeTicks: base.projectileLifetimeTicks,
      projectileDamage: Math.round(base.projectileDamage * 1.2),
    },
    'air-defense': {
      detectionRange: 54,
      windupTicks: base.windupTicks + 10,
      cooldownTicks: Math.ceil(base.cooldownTicks * 0.9),
      projectileSpeedPerTick: 0.65,
      projectileLifetimeTicks: base.projectileLifetimeTicks,
      projectileDamage: Math.round(base.projectileDamage * 0.75),
    },
  });
}

export function legacySortieDescriptor(seed: number): SortieRuntimeDescriptor {
  return freezeDescriptor({
    saveFormatVersion: LEGACY_SAVE_FORMAT_VERSION,
    seed,
    generatorId: GENERATOR_ID,
    generatorVersion: GENERATOR_VERSION,
    rulesVersion: LEGACY_SORTIE_RULES_VERSION,
    difficulty: DEFAULT_DIFFICULTY,
  });
}

export function latestSortieDescriptor(
  seed: number,
  difficulty: Difficulty = DEFAULT_DIFFICULTY,
  generatorVersion: SortieGeneratorVersion = LATEST_GENERATOR_VERSION,
): SortieRuntimeDescriptor {
  return freezeDescriptor({
    saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
    seed,
    generatorId: GENERATOR_ID,
    generatorVersion,
    rulesVersion: defaultRulesForGenerator(generatorVersion),
    difficulty,
  });
}

/** New deployments use the current rules. Generator-only links retain their original pairing. */
export function currentSortieDescriptor(
  seed: number,
  difficulty: Difficulty = DEFAULT_DIFFICULTY,
  generatorVersion: SortieGeneratorVersion = LATEST_GENERATOR_VERSION,
): SortieRuntimeDescriptor {
  const descriptor = latestSortieDescriptor(seed, difficulty, generatorVersion);
  if (!MISSILE_GENERATORS.has(generatorVersion)) return descriptor;
  return freezeDescriptor({ ...descriptor, rulesVersion: LATEST_SORTIE_RULES_VERSION });
}

export function isMuzzleRules(version: string): boolean {
  return version === MUZZLE_SORTIE_RULES_VERSION;
}

/** Validate a descriptor completely before callers generate a voxel world. */
export function resolveSortieRules(descriptor: SortieRuntimeDescriptor): SortieRules {
  assertUint32(descriptor.seed);
  if (descriptor.generatorId !== GENERATOR_ID) {
    throw new RangeError(`Unsupported sortie generator ${descriptor.generatorId}.`);
  }
  if (!isSortieGeneratorVersion(descriptor.generatorVersion)) {
    throw new RangeError(`Unsupported generator version ${descriptor.generatorVersion}.`);
  }
  if (!isDifficulty(descriptor.difficulty)) {
    throw new RangeError(`Unsupported sortie difficulty ${String(descriptor.difficulty)}.`);
  }
  const muzzleRules = isMuzzleRules(descriptor.rulesVersion);
  const mortarHitProfile =
    descriptor.rulesVersion === ALIGNED_MORTAR_HIT_SORTIE_RULES_VERSION || muzzleRules
      ? 'aligned'
      : descriptor.rulesVersion === COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION
        ? 'original'
        : undefined;
  const compoundInfantryHits =
    descriptor.rulesVersion === COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION || mortarHitProfile !== undefined;
  const compoundAircraftHits =
    descriptor.rulesVersion === COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION || compoundInfantryHits;
  const compoundGroundHits =
    descriptor.rulesVersion === COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION || compoundAircraftHits;
  const modelHits = descriptor.rulesVersion === MODEL_HIT_SORTIE_RULES_VERSION || compoundGroundHits;
  if (
    descriptor.saveFormatVersion === CURRENT_SAVE_FORMAT_VERSION &&
    (descriptor.rulesVersion === MISSILE_SORTIE_RULES_VERSION ||
      descriptor.rulesVersion === INDEPENDENT_AMMO_SORTIE_RULES_VERSION ||
      descriptor.rulesVersion === AIRCRAFT_HIT_SORTIE_RULES_VERSION ||
      modelHits) &&
    MISSILE_GENERATORS.has(descriptor.generatorVersion)
  ) {
    const base = resolveSortieRules({
      ...descriptor,
      rulesVersion: defaultRulesForGenerator(descriptor.generatorVersion),
    });
    const aircraft = enemyHelicopterVariant(descriptor.seed);
    return deepFreeze({
      ...base,
      descriptor: freezeDescriptor(descriptor),
      combat: {
        ...base.combat,
        ...(modelHits
          ? {
              threat: {
                ...base.combat.threat,
                playerCollisionRadius: 1.89,
                ...(compoundAircraftHits
                  ? { playerHitBoxes: helicopterHitBoxes('apache') }
                  : { playerTail: { behind: 2.6, height: 0.2, radius: 1.29 } }),
              },
            }
          : {}),
        missileTargeting: true,
        countermeasures: base.combat.countermeasures ?? { ...COUNTERMEASURE_TUNING, supplyCharges: {} },
        ...(muzzleRules ? { playerMuzzles: APACHE_MUZZLES } : {}),
      },
      ...(modelHits ? { groundHitVolumes: GROUND_HIT_VOLUMES } : {}),
      ...(compoundGroundHits ? { compoundGroundHits } : {}),
      ...(compoundInfantryHits ? { compoundInfantryHits } : {}),
      ...(mortarHitProfile === undefined ? {} : { mortarHitProfile }),
      ...(compoundAircraftHits ? { aircraftHitBoxes: helicopterHitBoxes(aircraft) } : {}),
      ...(descriptor.rulesVersion === AIRCRAFT_HIT_SORTIE_RULES_VERSION || modelHits
        ? { aircraftHitRadius: modelHits && aircraft === 'ka-50' ? 2.41 : AIRCRAFT_HIT_RADII[aircraft] }
        : {}),
      ...(descriptor.rulesVersion !== MISSILE_SORTIE_RULES_VERSION
        ? { missileAmmunition: MISSILE_AMMUNITION_BY_DIFFICULTY[descriptor.difficulty] }
        : {}),
    });
  }

  if (descriptor.saveFormatVersion === LEGACY_SAVE_FORMAT_VERSION) {
    if (
      descriptor.generatorVersion !== GENERATOR_VERSION ||
      descriptor.rulesVersion !== LEGACY_SORTIE_RULES_VERSION ||
      descriptor.difficulty !== DEFAULT_DIFFICULTY
    ) {
      throw new RangeError(
        'Legacy sortie saves require generator 1.0.0, rules 1.0.0 and standard difficulty.',
      );
    }
  } else if (descriptor.saveFormatVersion === CURRENT_SAVE_FORMAT_VERSION) {
    const compatibleModernIdentity =
      (descriptor.rulesVersion === VARIED_SORTIE_RULES_VERSION &&
        (descriptor.generatorVersion === GENERATOR_VERSION ||
          descriptor.generatorVersion === VARIED_GENERATOR_VERSION)) ||
      (descriptor.rulesVersion === PATROL_SORTIE_RULES_VERSION &&
        isPatrolRulesGenerator(descriptor.generatorVersion)) ||
      ((descriptor.rulesVersion === INERTIAL_SORTIE_RULES_VERSION ||
        descriptor.rulesVersion === COLLISION_SORTIE_RULES_VERSION) &&
        isDetailedGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === AERIAL_SORTIE_RULES_VERSION &&
        isAerialGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === GROUND_SORTIE_RULES_VERSION &&
        isGroundGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === STRATEGIC_SORTIE_RULES_VERSION &&
        isStrategicGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === ARMOR_SORTIE_RULES_VERSION &&
        isArmorGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === HOSTILE_SORTIE_RULES_VERSION &&
        isHostileGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === STABILIZED_COLLISION_SORTIE_RULES_VERSION &&
        isDesertDetailGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION &&
        isCalibratedDifficultyGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === EXPLOSIVE_SORTIE_RULES_VERSION &&
        isExplosiveGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === OPERATIONS_SORTIE_RULES_VERSION &&
        isOperationsGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === CONVOY_SORTIE_RULES_VERSION &&
        isConvoyGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === LARGE_BATTLEFIELD_SORTIE_RULES_VERSION &&
        isLargeBattlefieldGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === CARGO_SORTIE_RULES_VERSION &&
        isCargoGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === AIRFIELD_RESPONSE_SORTIE_RULES_VERSION &&
        isAirfieldResponseGenerator(descriptor.generatorVersion) &&
        !isExpandedWideHoverPadsGenerator(descriptor.generatorVersion) &&
        !isExpandedForestWideHoverPadsGenerator(descriptor.generatorVersion) &&
        !isExpandedDesertExtraFineWideHoverPadsGenerator(descriptor.generatorVersion) &&
        !isExpandedForestExtraFineWideHoverPadsGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === LARGE_OPERATIONS_SORTIE_RULES_VERSION &&
        isLargeOperationsGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION &&
        isCheckpointInfrastructureGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === WIDE_HOVER_PADS_SORTIE_RULES_VERSION &&
        isWideHoverPadsGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === STRATEGIC_BATTERY_SORTIE_RULES_VERSION &&
        isStrategicBatteryGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION &&
        isExpandedWideHoverPadsGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION &&
        isExpandedForestWideHoverPadsGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION &&
        isExpandedDesertExtraFineWideHoverPadsGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION &&
        isExpandedForestExtraFineWideHoverPadsGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === AMMO_DROP_SORTIE_RULES_VERSION &&
        isAmmoDropGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === SCENERY_FIRE_SORTIE_RULES_VERSION &&
        isSceneryFireGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === COUNTERMEASURES_SORTIE_RULES_VERSION &&
        isCountermeasuresGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === FIELD_OBJECTIVES_SORTIE_RULES_VERSION &&
        isFieldObjectivesGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION &&
        isStructureObjectivesGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION &&
        isRecoveryObjectivesGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === RECON_OBJECTIVES_SORTIE_RULES_VERSION &&
        isReconObjectivesGenerator(descriptor.generatorVersion)) ||
      (descriptor.rulesVersion === DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION &&
        isDefenseObjectivesGenerator(descriptor.generatorVersion));
    if (!compatibleModernIdentity) {
      throw new RangeError(
        `Incompatible modern sortie generator ${descriptor.generatorVersion} and rules ${descriptor.rulesVersion}.`,
      );
    }
  } else {
    throw new RangeError(`Unsupported sortie save format ${String(descriptor.saveFormatVersion)}.`);
  }

  const resolved = freezeDescriptor(descriptor);
  let combat = COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === LEGACY_SORTIE_RULES_VERSION) combat = LEGACY_COMBAT_CONFIG;
  if (resolved.rulesVersion === INERTIAL_SORTIE_RULES_VERSION)
    combat = INERTIAL_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === COLLISION_SORTIE_RULES_VERSION)
    combat = COLLISION_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === AERIAL_SORTIE_RULES_VERSION)
    combat = AERIAL_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === GROUND_SORTIE_RULES_VERSION)
    combat = GROUND_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === STRATEGIC_SORTIE_RULES_VERSION)
    combat = STRATEGIC_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === ARMOR_SORTIE_RULES_VERSION)
    combat = ARMOR_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === HOSTILE_SORTIE_RULES_VERSION)
    combat = HOSTILE_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === STABILIZED_COLLISION_SORTIE_RULES_VERSION)
    combat = STABILIZED_COLLISION_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION)
    combat = CALIBRATED_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === EXPLOSIVE_SORTIE_RULES_VERSION)
    combat = EXPLOSIVE_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (
    resolved.rulesVersion === OPERATIONS_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === CONVOY_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === CARGO_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === AIRFIELD_RESPONSE_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === LARGE_BATTLEFIELD_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === LARGE_OPERATIONS_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === STRATEGIC_BATTERY_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION
  )
    combat = EXPLOSIVE_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === AMMO_DROP_SORTIE_RULES_VERSION)
    combat = AMMO_DROP_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (resolved.rulesVersion === SCENERY_FIRE_SORTIE_RULES_VERSION)
    combat = SCENERY_FIRE_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  if (
    resolved.rulesVersion === COUNTERMEASURES_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === FIELD_OBJECTIVES_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === RECON_OBJECTIVES_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION
  )
    combat = COUNTERMEASURES_COMBAT_BY_DIFFICULTY[resolved.difficulty];
  const resourceBudget =
    resolved.rulesVersion === LARGE_BATTLEFIELD_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === LARGE_OPERATIONS_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    resolved.rulesVersion === STRATEGIC_BATTERY_SORTIE_RULES_VERSION
      ? LARGE_BATTLEFIELD_RESOURCE_BUDGETS[resolved.difficulty]
      : resolved.rulesVersion === OPERATIONS_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === CONVOY_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === CARGO_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === AIRFIELD_RESPONSE_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === AMMO_DROP_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === SCENERY_FIRE_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === COUNTERMEASURES_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === FIELD_OBJECTIVES_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === RECON_OBJECTIVES_SORTIE_RULES_VERSION ||
          resolved.rulesVersion === DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION
        ? OPERATIONS_RESOURCE_BUDGETS[resolved.difficulty]
        : resolved.rulesVersion === CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION ||
            resolved.rulesVersion === EXPLOSIVE_SORTIE_RULES_VERSION
          ? CALIBRATED_RESOURCE_BUDGETS[resolved.difficulty]
          : undefined;
  return Object.freeze({
    descriptor: resolved,
    combat,
    mission: LEGACY_MISSION_CONFIG,
    ...(resourceBudget === undefined ? {} : { resourceBudget }),
  });
}

export function isSortieRulesVersion(value: string): value is SortieRulesVersion {
  return (
    value === LEGACY_SORTIE_RULES_VERSION ||
    value === VARIED_SORTIE_RULES_VERSION ||
    value === PATROL_SORTIE_RULES_VERSION ||
    value === INERTIAL_SORTIE_RULES_VERSION ||
    value === COLLISION_SORTIE_RULES_VERSION ||
    value === AERIAL_SORTIE_RULES_VERSION ||
    value === GROUND_SORTIE_RULES_VERSION ||
    value === STRATEGIC_SORTIE_RULES_VERSION ||
    value === ARMOR_SORTIE_RULES_VERSION ||
    value === HOSTILE_SORTIE_RULES_VERSION ||
    value === STABILIZED_COLLISION_SORTIE_RULES_VERSION ||
    value === CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION ||
    value === EXPLOSIVE_SORTIE_RULES_VERSION ||
    value === OPERATIONS_SORTIE_RULES_VERSION ||
    value === CONVOY_SORTIE_RULES_VERSION ||
    value === LARGE_BATTLEFIELD_SORTIE_RULES_VERSION ||
    value === CARGO_SORTIE_RULES_VERSION ||
    value === AIRFIELD_RESPONSE_SORTIE_RULES_VERSION ||
    value === LARGE_OPERATIONS_SORTIE_RULES_VERSION ||
    value === CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION ||
    value === WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    value === STRATEGIC_BATTERY_SORTIE_RULES_VERSION ||
    value === EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    value === EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    value === EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    value === EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION ||
    value === AMMO_DROP_SORTIE_RULES_VERSION ||
    value === SCENERY_FIRE_SORTIE_RULES_VERSION ||
    value === COUNTERMEASURES_SORTIE_RULES_VERSION ||
    value === FIELD_OBJECTIVES_SORTIE_RULES_VERSION ||
    value === STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION ||
    value === RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION ||
    value === RECON_OBJECTIVES_SORTIE_RULES_VERSION ||
    value === DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION ||
    value === MISSILE_SORTIE_RULES_VERSION ||
    value === INDEPENDENT_AMMO_SORTIE_RULES_VERSION ||
    value === AIRCRAFT_HIT_SORTIE_RULES_VERSION ||
    value === MODEL_HIT_SORTIE_RULES_VERSION ||
    value === COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION ||
    value === COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION ||
    value === COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION ||
    value === COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION ||
    value === ALIGNED_MORTAR_HIT_SORTIE_RULES_VERSION ||
    value === MUZZLE_SORTIE_RULES_VERSION
  );
}

export function defaultRulesForGenerator(version: SortieGeneratorVersion): SortieRulesVersion {
  if (isDefenseObjectivesGenerator(version)) return DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION;
  if (isReconObjectivesGenerator(version)) return RECON_OBJECTIVES_SORTIE_RULES_VERSION;
  if (isRecoveryObjectivesGenerator(version)) return RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION;
  if (isStructureObjectivesGenerator(version)) return STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION;
  if (isFieldObjectivesGenerator(version)) return FIELD_OBJECTIVES_SORTIE_RULES_VERSION;
  if (isCountermeasuresGenerator(version)) return COUNTERMEASURES_SORTIE_RULES_VERSION;
  if (isSceneryFireGenerator(version)) return SCENERY_FIRE_SORTIE_RULES_VERSION;
  if (isAmmoDropGenerator(version)) return AMMO_DROP_SORTIE_RULES_VERSION;
  if (isExpandedForestExtraFineWideHoverPadsGenerator(version))
    return EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION;
  if (isExpandedDesertExtraFineWideHoverPadsGenerator(version))
    return EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION;
  if (isExpandedForestWideHoverPadsGenerator(version))
    return EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION;
  if (isExpandedWideHoverPadsGenerator(version)) return EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION;
  if (isStrategicBatteryGenerator(version)) return STRATEGIC_BATTERY_SORTIE_RULES_VERSION;
  if (isWideHoverPadsGenerator(version)) return WIDE_HOVER_PADS_SORTIE_RULES_VERSION;
  if (isCheckpointInfrastructureGenerator(version)) return CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION;
  if (isLargeOperationsGenerator(version)) return LARGE_OPERATIONS_SORTIE_RULES_VERSION;
  if (isAirfieldResponseGenerator(version)) return AIRFIELD_RESPONSE_SORTIE_RULES_VERSION;
  if (isCargoGenerator(version)) return CARGO_SORTIE_RULES_VERSION;
  if (isLargeBattlefieldGenerator(version)) return LARGE_BATTLEFIELD_SORTIE_RULES_VERSION;
  if (isConvoyGenerator(version)) return CONVOY_SORTIE_RULES_VERSION;
  if (isOperationsGenerator(version)) return OPERATIONS_SORTIE_RULES_VERSION;
  if (isExplosiveGenerator(version)) return EXPLOSIVE_SORTIE_RULES_VERSION;
  if (isCalibratedDifficultyGenerator(version)) return CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION;
  if (isHostileGenerator(version)) return HOSTILE_SORTIE_RULES_VERSION;
  if (isArmorGenerator(version)) return ARMOR_SORTIE_RULES_VERSION;
  if (isStrategicGenerator(version)) return STRATEGIC_SORTIE_RULES_VERSION;
  if (isGroundGenerator(version)) return GROUND_SORTIE_RULES_VERSION;
  if (isAerialGenerator(version)) return AERIAL_SORTIE_RULES_VERSION;
  if (isDetailedGenerator(version)) return COLLISION_SORTIE_RULES_VERSION;
  return isPatrolRulesGenerator(version) ? PATROL_SORTIE_RULES_VERSION : VARIED_SORTIE_RULES_VERSION;
}

export function isOperationsGenerator(version: SortieGeneratorVersion): boolean {
  return (
    version === OPERATIONS_DESERT_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_FOREST_FINE_GENERATOR_VERSION ||
    version === OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION
  );
}

export function isConvoyGenerator(version: SortieGeneratorVersion): boolean {
  return (
    version === CONVOY_DESERT_FINE_GENERATOR_VERSION ||
    version === CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === CONVOY_FOREST_FINE_GENERATOR_VERSION ||
    version === CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION
  );
}

function isExplosiveGenerator(version: SortieGeneratorVersion): boolean {
  return (
    version === EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION ||
    version === EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION
  );
}

function isCalibratedDifficultyGenerator(version: SortieGeneratorVersion): boolean {
  return (
    !isDefenseObjectivesGenerator(version) &&
    !isReconObjectivesGenerator(version) &&
    !isRecoveryObjectivesGenerator(version) &&
    !isStructureObjectivesGenerator(version) &&
    !isFieldObjectivesGenerator(version) &&
    !isCountermeasuresGenerator(version) &&
    !isSceneryFireGenerator(version) &&
    !isAmmoDropGenerator(version) &&
    !isAirfieldResponseGenerator(version) &&
    !isCargoGenerator(version) &&
    !isExpandedForestExtraFineWideHoverPadsGenerator(version) &&
    !isExpandedDesertExtraFineWideHoverPadsGenerator(version) &&
    !isExpandedForestWideHoverPadsGenerator(version) &&
    !isExpandedWideHoverPadsGenerator(version) &&
    !isStrategicBatteryGenerator(version) &&
    !isWideHoverPadsGenerator(version) &&
    !isCheckpointInfrastructureGenerator(version) &&
    !isLargeOperationsGenerator(version) &&
    !isLargeBattlefieldGenerator(version) &&
    !isConvoyGenerator(version) &&
    !isOperationsGenerator(version) &&
    !isExplosiveGenerator(version) &&
    (isDesertDetailGenerator(version) ||
      isForestGenerator(version) ||
      isArcticGenerator(version) ||
      isExpandedGenerator(version))
  );
}

function isHostileGenerator(version: SortieGeneratorVersion): boolean {
  return (
    version === HOSTILE_FINE_GENERATOR_VERSION ||
    version === HOSTILE_EXTRA_FINE_GENERATOR_VERSION ||
    version === CAMP_FINE_GENERATOR_VERSION ||
    version === CAMP_EXTRA_FINE_GENERATOR_VERSION ||
    isDesertDetailGenerator(version)
  );
}

function isDesertDetailGenerator(version: SortieGeneratorVersion): boolean {
  return (
    version === DESERT_DETAIL_FINE_GENERATOR_VERSION || version === DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION
  );
}

function isArmorGenerator(version: SortieGeneratorVersion): boolean {
  return version === ARMOR_FINE_GENERATOR_VERSION || version === ARMOR_EXTRA_FINE_GENERATOR_VERSION;
}

function isStrategicGenerator(version: SortieGeneratorVersion): boolean {
  return version === STRATEGIC_FINE_GENERATOR_VERSION || version === STRATEGIC_EXTRA_FINE_GENERATOR_VERSION;
}

function isGroundGenerator(version: SortieGeneratorVersion): boolean {
  return version === GROUND_FINE_GENERATOR_VERSION || version === GROUND_EXTRA_FINE_GENERATOR_VERSION;
}

function isAerialGenerator(version: SortieGeneratorVersion): boolean {
  return version === AERIAL_FINE_GENERATOR_VERSION || version === AERIAL_EXTRA_FINE_GENERATOR_VERSION;
}

function isDetailedGenerator(version: SortieGeneratorVersion): boolean {
  return version === DETAIL_HALF_GENERATOR_VERSION || version === DETAIL_QUARTER_GENERATOR_VERSION;
}

function isPatrolRulesGenerator(version: SortieGeneratorVersion): boolean {
  return (
    version === PATROL_GENERATOR_VERSION ||
    version === RIDGE_GENERATOR_VERSION ||
    version === HALF_RESOLUTION_GENERATOR_VERSION ||
    version === QUARTER_RESOLUTION_GENERATOR_VERSION ||
    isDetailedGenerator(version)
  );
}

export function isDifficulty(value: string): value is Difficulty {
  return value === 'relaxed' || value === 'standard' || value === 'veteran';
}

function createCombatConfig(
  threatTuning: Pick<CombatConfig['threat'], 'projectileDamage' | 'windupTicks' | 'cooldownTicks'>,
  flight: Readonly<FlightConfig> = LEGACY_FLIGHT_CONFIG,
): Readonly<CombatConfig> {
  return deepFreeze({
    flight,
    cannon: {
      range: 70,
      damage: 18,
      cooldownTicks: 6,
      terrainBlastRadius: 1.4,
      terrainBlastStrength: 0.3,
    },
    rocket: {
      speedPerTick: 1.2,
      lifetimeTicks: 90,
      cooldownTicks: 30,
      activeLimit: 4,
      blastRadius: 5,
      blastStrength: 0.9,
      maximumDamage: 70,
    },
    threat: {
      detectionRange: 52,
      windupTicks: threatTuning.windupTicks,
      cooldownTicks: threatTuning.cooldownTicks,
      projectileSpeedPerTick: 0.65,
      projectileLifetimeTicks: 150,
      projectileDamage: threatTuning.projectileDamage,
      playerCollisionRadius: 1.8,
      supportTolerance: 0.25,
      activeProjectileLimit: 12,
    },
    defaultAimDistance: 28,
    muzzleOffsetY: -1,
    supplyMaximumSpeed: 1.6,
    supplyMaximumClearance: 4.5,
  });
}

function freezeDescriptor(descriptor: SortieRuntimeDescriptor): SortieRuntimeDescriptor {
  return Object.freeze({ ...descriptor });
}

function assertUint32(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffff_ffff) {
    throw new RangeError('Sortie seed must be an unsigned 32-bit integer.');
  }
}

function deepFreeze<T>(value: T): Readonly<T> {
  if (value === null || typeof value !== 'object') return value;
  for (const nested of Object.values(value)) deepFreeze(nested);
  return Object.freeze(value);
}
