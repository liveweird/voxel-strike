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

export interface GeneratedSortie {
  readonly mission: MissionDefinition;
  readonly world: VoxelWorld;
  readonly structures: readonly StructureDefinition[];
  readonly combat: CombatDefinition;
  readonly materials: readonly MaterialDefinition[];
  readonly landmarks: readonly GeneratedLandmark[];
}
