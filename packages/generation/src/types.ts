import type { MaterialDefinition, MissionDefinition, StableId, WorldVector3 } from '@voxel-strike/contracts';
import type { CombatDefinition } from '@voxel-strike/simulation';
import type { StructureDefinition, VoxelWorld } from '@voxel-strike/voxels';

export type LandmarkKind = 'spawn' | 'extraction' | 'objective' | 'structure' | 'threat' | 'supply';

export interface GeneratedLandmark {
  readonly id: StableId;
  readonly kind: LandmarkKind;
  /** Mission objective identity for a rescue or retrieval subject. */
  readonly objectiveId?: StableId;
  readonly position: Readonly<WorldVector3>;
  /** Horizontal gameplay clearance or interaction radius. */
  readonly radius: number;
}

export type FieldObjectiveAssignment =
  | {
      readonly objectiveId: StableId;
      readonly kind: 'aircraft' | 'ground' | 'convoy';
    }
  | {
      readonly objectiveId: StableId;
      readonly kind: 'sector';
      readonly center: Readonly<WorldVector3>;
      readonly radius: number;
    };

export type RecoveryScenarioKind = 'prisoner-of-war' | 'downed-pilot' | 'crash-black-box';

export interface RecoveryScenarioAssignment {
  readonly objectiveId: StableId;
  readonly kind: RecoveryScenarioKind;
}

/** Authored ground miniature identity. Combat behavior is configured by the threat definition. */
export type GroundEquipmentId =
  | 'uaz-469'
  | 'btr-80'
  | 'igla'
  | 'strela'
  | 'mortar-team'
  | 'bmp-2'
  | 't-72'
  | 't-80'
  | 'zsu-23-4'
  | '2k22-tunguska-m'
  | '9k33-osa'
  | '9k37-buk'
  | 's-300ps'
  | 'scud-b'
  | 'bm-21-grad';

export interface GeneratedSortie {
  readonly mission: MissionDefinition;
  readonly world: VoxelWorld;
  readonly structures: readonly StructureDefinition[];
  readonly combat: CombatDefinition;
  readonly materials: readonly MaterialDefinition[];
  readonly landmarks: readonly GeneratedLandmark[];
  readonly equipment?: Readonly<Record<StableId, GroundEquipmentId>>;
  /** Fixed-level visual water derived from authoritative solid banks and beds. */
  readonly waterBodies?: readonly WaterBody[];
  /** Dry, seeded military sites and their road connections. */
  readonly installations?: readonly GeneratedInstallation[];
  /** Exact, immutable actor assignment for the generated field objective. */
  readonly fieldObjective?: FieldObjectiveAssignment;
  /** Named personnel or equipment recovery assigned to an established safe hover site. */
  readonly recoveryScenario?: RecoveryScenarioAssignment;
}

export interface WaterSpan {
  /** Integer world-space row covering [z, z + 1). */
  readonly z: number;
  /** Half-open world-space interval [minX, maxX). */
  readonly minX: number;
  readonly maxX: number;
}

export interface WaterBody {
  readonly id: StableId;
  readonly kind: 'river' | 'lake';
  readonly level: number;
  readonly spans: readonly WaterSpan[];
}

export interface InstallationBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface GeneratedInstallation {
  readonly id: StableId;
  readonly kind: 'airfield' | 'base';
  /** Optional tactical map label for an augmented installation. */
  readonly label?: string;
  /** Half-open world-space rectangle. */
  readonly bounds: InstallationBounds;
  readonly position: Readonly<WorldVector3>;
  readonly structureIds: readonly StableId[];
  readonly accessRoad: readonly Readonly<{ x: number; z: number }>[];
  readonly targetId: StableId;
}
