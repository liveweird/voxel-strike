import {
  validateContract,
  type SceneryFireKind,
  type StableId,
  type VoxelCoordinate,
} from '@voxel-strike/contracts';

import type { RemovedVoxel } from './blast.js';
import type { VoxelEditResult } from './types.js';
import { VoxelWorld } from './world.js';

const DEFAULT_MAX_CELLS_PER_STRUCTURE = 16_384;
const DEFAULT_MAX_CELLS_PER_EVALUATION = 65_536;

export interface StructureDefinition {
  readonly id: StableId;
  readonly cells: readonly Readonly<VoxelCoordinate>[];
  /** Optional explicitly combustible subset used by damage-triggered scenery effects. */
  readonly sceneryFire?: {
    readonly kind: SceneryFireKind;
    readonly cells: readonly Readonly<VoxelCoordinate>[];
  };
}

export interface StructureSupportOptions {
  readonly maxCellsPerStructure?: number;
  readonly maxCellsPerEvaluation?: number;
}

export interface StructureBounds {
  /** Inclusive occupied-cell bounds. */
  readonly min: Readonly<VoxelCoordinate>;
  /** Inclusive occupied-cell bounds. */
  readonly max: Readonly<VoxelCoordinate>;
}

export interface StructureFragment {
  readonly id: StableId;
  readonly sourceStructureId: StableId;
  readonly voxels: readonly RemovedVoxel[];
  readonly bounds: StructureBounds;
}

export interface CollapseResult extends VoxelEditResult {
  readonly removedVoxels: readonly RemovedVoxel[];
  readonly fragments: readonly StructureFragment[];
  /** Call collapseAffected([]) on a later tick to continue this whole-structure queue. */
  readonly pendingStructureIds: readonly StableId[];
}

interface RegisteredStructure {
  readonly id: StableId;
  readonly cells: readonly Readonly<VoxelCoordinate>[];
}

const coordinateKey = ({ x, y, z }: Readonly<VoxelCoordinate>): string => `${x},${y},${z}`;

const compareCoordinatesZyx = (left: Readonly<VoxelCoordinate>, right: Readonly<VoxelCoordinate>): number =>
  left.z - right.z || left.y - right.y || left.x - right.x;

const neighbors = ({ x, y, z }: Readonly<VoxelCoordinate>): readonly VoxelCoordinate[] => [
  { x: x - 1, y, z },
  { x: x + 1, y, z },
  { x, y: y - 1, z },
  { x, y: y + 1, z },
  { x, y, z: z - 1 },
  { x, y, z: z + 1 },
];

const validatePositiveSafeInteger = (value: number, label: string): void => {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive safe integer.`);
  }
};

const boundsFor = (voxels: readonly RemovedVoxel[]): StructureBounds => {
  const first = voxels[0];
  if (first === undefined) throw new RangeError('A structure fragment cannot be empty.');
  const min = { ...first.coordinate };
  const max = { ...first.coordinate };
  for (const { coordinate } of voxels.slice(1)) {
    min.x = Math.min(min.x, coordinate.x);
    min.y = Math.min(min.y, coordinate.y);
    min.z = Math.min(min.z, coordinate.z);
    max.x = Math.max(max.x, coordinate.x);
    max.y = Math.max(max.y, coordinate.y);
    max.z = Math.max(max.z, coordinate.z);
  }
  return { min, max };
};

/**
 * Tracks stable structure ownership and performs bounded, complete local support checks.
 * Registered ownership deliberately survives voxel removal; structures never support each other.
 */
export class StructureSupport {
  readonly #world: VoxelWorld;
  readonly #structures = new Map<StableId, RegisteredStructure>();
  readonly #ownerByCell = new Map<string, StableId>();
  readonly #pending = new Set<StableId>();
  #fragmentSequence = 0;
  readonly #maxCellsPerStructure: number;
  readonly #maxCellsPerEvaluation: number;

  constructor(
    world: VoxelWorld,
    definitions: readonly StructureDefinition[],
    options: StructureSupportOptions = {},
  ) {
    this.#world = world;
    this.#maxCellsPerStructure = options.maxCellsPerStructure ?? DEFAULT_MAX_CELLS_PER_STRUCTURE;
    this.#maxCellsPerEvaluation = options.maxCellsPerEvaluation ?? DEFAULT_MAX_CELLS_PER_EVALUATION;
    validatePositiveSafeInteger(this.#maxCellsPerStructure, 'Maximum cells per structure');
    validatePositiveSafeInteger(this.#maxCellsPerEvaluation, 'Maximum cells per evaluation');
    if (this.#maxCellsPerEvaluation < this.#maxCellsPerStructure) {
      throw new RangeError('Maximum cells per evaluation must be at least the maximum cells per structure.');
    }

    for (const definition of definitions) this.#register(definition);
  }

  getRemainingVoxelCount(id: StableId): number | undefined {
    const structure = this.#structures.get(id);
    if (structure === undefined) return undefined;
    return structure.cells.reduce(
      (count, coordinate) =>
        count +
        (this.#world.isSolidMaterial(this.#world.getVoxel(coordinate.x, coordinate.y, coordinate.z)) ? 1 : 0),
      0,
    );
  }

  collapseAffected(removedVoxels: readonly RemovedVoxel[]): CollapseResult {
    for (const { coordinate } of removedVoxels) this.#queueAffectedByRemoval(coordinate);

    const selected: RegisteredStructure[] = [];
    let remainingBudget = this.#maxCellsPerEvaluation;
    for (const id of [...this.#pending].sort()) {
      const structure = this.#structures.get(id);
      if (structure === undefined) {
        this.#pending.delete(id);
        continue;
      }
      if (structure.cells.length > remainingBudget) continue;
      selected.push(structure);
      remainingBudget -= structure.cells.length;
    }

    const fragments: StructureFragment[] = [];
    for (const structure of selected) {
      // A prior selected structure may have queued this one again while collapsing.
      // Clear it at evaluation time so completed work never leaks into the next tick.
      this.#pending.delete(structure.id);
      for (const component of this.#unsupportedComponents(structure)) {
        const voxels = component.map((coordinate) => ({
          coordinate,
          materialId: this.#world.getVoxel(coordinate.x, coordinate.y, coordinate.z),
        }));
        const sequence = ++this.#fragmentSequence;
        fragments.push({
          id: `fragment-${sequence}`,
          sourceStructureId: structure.id,
          voxels,
          bounds: boundsFor(voxels),
        });
        for (const { coordinate } of voxels) {
          const aboveOwner = this.#ownerByCell.get(
            coordinateKey({ x: coordinate.x, y: coordinate.y + 1, z: coordinate.z }),
          );
          if (aboveOwner !== undefined && aboveOwner !== structure.id) this.#pending.add(aboveOwner);
        }
      }
    }

    const removed = fragments
      .flatMap(({ voxels }) => voxels)
      .sort((left, right) => compareCoordinatesZyx(left.coordinate, right.coordinate));
    const editResult = this.#world.applyEdits(
      removed.map(({ coordinate }) => ({ coordinate, materialId: 0 })),
    );
    return {
      ...editResult,
      removedVoxels: removed,
      fragments,
      pendingStructureIds: [...this.#pending].sort(),
    };
  }

  #register(definition: StructureDefinition): void {
    if (!validateContract('StableId', definition.id)) {
      throw new RangeError('Structure id must be a stable lowercase kebab-case id.');
    }
    if (this.#structures.has(definition.id)) {
      throw new RangeError(`Found duplicate structure id ${definition.id}.`);
    }
    if (definition.cells.length === 0) {
      throw new RangeError(`Structure ${definition.id} must own at least one cell.`);
    }
    if (definition.cells.length > this.#maxCellsPerStructure) {
      throw new RangeError(`Structure ${definition.id} exceeds the configured cell limit.`);
    }

    const cells = definition.cells.map((coordinate) => ({ ...coordinate }));
    for (const coordinate of cells) {
      const key = coordinateKey(coordinate);
      const owner = this.#ownerByCell.get(key);
      if (owner !== undefined) {
        throw new RangeError(`Structure cell ${key} is already owned by ${owner}.`);
      }
      const materialId = this.#world.getVoxel(coordinate.x, coordinate.y, coordinate.z);
      if (!this.#world.isSolidMaterial(materialId)) {
        throw new RangeError(`Structure cell ${key} must contain an occupied solid voxel.`);
      }
      this.#ownerByCell.set(key, definition.id);
    }
    cells.sort(compareCoordinatesZyx);
    this.#structures.set(definition.id, { id: definition.id, cells });
  }

  #queueAffectedByRemoval(coordinate: Readonly<VoxelCoordinate>): void {
    const directOwner = this.#ownerByCell.get(coordinateKey(coordinate));
    if (directOwner !== undefined) this.#pending.add(directOwner);
    const aboveOwner = this.#ownerByCell.get(
      coordinateKey({ x: coordinate.x, y: coordinate.y + 1, z: coordinate.z }),
    );
    if (aboveOwner !== undefined) this.#pending.add(aboveOwner);
  }

  #unsupportedComponents(structure: RegisteredStructure): readonly (readonly VoxelCoordinate[])[] {
    const active = new Map<string, Readonly<VoxelCoordinate>>();
    for (const coordinate of structure.cells) {
      const materialId = this.#world.getVoxel(coordinate.x, coordinate.y, coordinate.z);
      if (this.#world.isSolidMaterial(materialId)) active.set(coordinateKey(coordinate), coordinate);
    }

    const unsupported: VoxelCoordinate[][] = [];
    while (active.size > 0) {
      // Cells enter the map in Z/Y/X order; deletion preserves the order of the remainder.
      const seed = active.values().next().value;
      if (seed === undefined) break;
      const component: VoxelCoordinate[] = [];
      const queue: Readonly<VoxelCoordinate>[] = [seed];
      active.delete(coordinateKey(seed));
      let supported = false;

      for (let index = 0; index < queue.length; index += 1) {
        const coordinate = queue[index];
        if (coordinate === undefined) continue;
        component.push({ ...coordinate });
        if (coordinate.y === 0) {
          supported = true;
        } else {
          const below = { x: coordinate.x, y: coordinate.y - 1, z: coordinate.z };
          const belowMaterial = this.#world.getVoxel(below.x, below.y, below.z);
          if (this.#world.isSolidMaterial(belowMaterial) && !this.#ownerByCell.has(coordinateKey(below))) {
            supported = true;
          }
        }

        for (const neighbor of neighbors(coordinate)) {
          const key = coordinateKey(neighbor);
          const connected = active.get(key);
          if (connected === undefined) continue;
          active.delete(key);
          queue.push(connected);
        }
      }

      component.sort(compareCoordinatesZyx);
      if (!supported) unsupported.push(component);
    }
    return unsupported;
  }
}
