import type { SortieCommand, SortieEvent, SortieSnapshot } from '@voxel-strike/contracts';

import type { DestructionCommit } from '../combat/types.js';

export interface MissionConfig {
  readonly objectiveInteractionTicks: number;
  readonly extractionInteractionTicks: number;
  readonly interactionRadius: number;
  readonly maximumHorizontalSpeed: number;
  readonly maximumVerticalSpeed: number;
  readonly maximumClearance: number;
}

export interface MissionFrame {
  readonly snapshot: SortieSnapshot;
  readonly events: readonly SortieEvent[];
  readonly dirtyChunks: readonly string[];
  readonly destructionCommits: readonly DestructionCommit[];
}

export interface SortieSession {
  getSnapshot(): SortieSnapshot;
  step(command: SortieCommand): MissionFrame;
}
