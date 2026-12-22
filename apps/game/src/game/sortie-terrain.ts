import type { VoxelCoordinate, WorldVector3 } from '@voxel-strike/contracts';
import type { WaterBody } from '@voxel-strike/generation';
import type { CombatEnvironment, DestructionCommit, Explosion } from '@voxel-strike/simulation';
import {
  applyBlast,
  compareChunkKeys,
  meshChunk,
  meshGreedyChunkPair,
  meshMergedSurface,
  StructureSupport,
  surfaceHeight,
  sweepVoxelBox,
  traceSegment,
  type ChunkMesh,
  type CollapseResult,
  type GreedyChunkMeshPair,
  type MergedSurfaceMesh,
  type RemovedVoxel,
  type StructureDefinition,
  type VoxelHit,
  type VoxelSweepHit,
  type VoxelSweepContactPolicy,
  type VoxelWorld,
} from '@voxel-strike/voxels';
import type { ChunkGeometrySource } from '../chunk-renderer';

/** Connects fixed-tick combat, authoritative voxels and derived chunk geometry. */
export class SortieTerrain implements CombatEnvironment, ChunkGeometrySource {
  readonly bounds;
  readonly terrainCellSize;
  readonly waterLevel?: (x: number, z: number) => number | undefined;
  readonly #support: StructureSupport;
  readonly #structures = new Map<string, readonly Readonly<VoxelCoordinate>[]>();
  readonly #structureIdByCell = new Map<string, string>();
  readonly #structureVoxelCounts = new Map<string, number>();
  #pendingStructureIds: readonly string[] = [];
  #lastBlastCenter: WorldVector3 = { x: 0, y: 0, z: 0 };

  constructor(
    readonly world: VoxelWorld,
    structures: readonly StructureDefinition[],
    waterBodies: readonly WaterBody[] = [],
    destructibleStructureIds: readonly string[] = [],
  ) {
    this.terrainCellSize = world.voxelSize;
    this.bounds = {
      minX: 0,
      maxX: world.dimensions.x * world.voxelSize,
      minZ: 0,
      maxZ: world.dimensions.z * world.voxelSize,
    };
    // Quarter-size authored structures can contain more than the original 16k cells.
    const supportOptions =
      world.voxelSize === 0.25 ? { maxCellsPerStructure: 65_536, maxCellsPerEvaluation: 262_144 } : undefined;
    this.#support = new StructureSupport(world, structures, supportOptions);
    for (const id of destructibleStructureIds) {
      const structure = structures.find((candidate) => candidate.id === id);
      if (structure === undefined) throw new RangeError(`Unknown destructible structure ${id}.`);
      if (this.#structures.has(id)) throw new RangeError(`Duplicate destructible structure ${id}.`);
      const cells = structure.cells.map((coordinate) => Object.freeze({ ...coordinate }));
      this.#structures.set(id, cells);
      this.#structureVoxelCounts.set(id, cells.length);
      for (const coordinate of cells) this.#structureIdByCell.set(coordinateKey(coordinate), id);
    }
    if (waterBodies.length > 0) {
      // One physical-unit column per cell, independent of voxel density. Zero denotes dry land.
      const width = Math.ceil(this.bounds.maxX);
      const depth = Math.ceil(this.bounds.maxZ);
      const levels = new Float32Array(width * depth);
      for (const body of waterBodies) {
        for (const { z, minX, maxX } of body.spans) {
          levels.fill(body.level, z * width + minX, z * width + maxX);
        }
      }
      this.waterLevel = (x, z) => {
        if (x < 0 || z < 0 || x >= width || z >= depth) return undefined;
        return levels[Math.floor(z) * width + Math.floor(x)] || undefined;
      };
    }
  }

  getChunks(): readonly string[] {
    return this.world.getChunks();
  }

  hasAllocatedChunk(key: string): boolean {
    return this.world.hasAllocatedChunk(key);
  }

  meshChunk(key: string): ChunkMesh {
    const snapshot = this.world.captureMeshSnapshot(key);
    if (snapshot) return meshChunk(snapshot);
    return { positions: new Float32Array(), indices: new Uint32Array(), colors: new Float32Array() };
  }

  meshCollisionChunk(key: string): MergedSurfaceMesh {
    const snapshot = this.world.captureMeshSnapshot(key);
    if (snapshot) return meshMergedSurface(snapshot);
    return { positions: new Float32Array(), indices: new Uint32Array() };
  }

  meshChunkPair(key: string): GreedyChunkMeshPair | undefined {
    // Published one-unit terrain uses per-face render geometry.
    if (this.world.voxelSize >= 1) return undefined;
    const snapshot = this.world.captureMeshSnapshot(key);
    return snapshot ? meshGreedyChunkPair(snapshot) : undefined;
  }

  surfaceHeight(x: number, z: number): number | undefined {
    return surfaceHeight(this.world, x, z);
  }

  /** Exposed water follows the live terrain and reappears when a bridge is destroyed. */
  waterSurfaceHeight(x: number, z: number): number | undefined {
    const level = this.waterLevel?.(x, z);
    return level !== undefined && (this.surfaceHeight(x, z) ?? 0) < level ? level : undefined;
  }

  sweepTerrain(
    start: Readonly<WorldVector3>,
    end: Readonly<WorldVector3>,
    halfExtents: Readonly<WorldVector3>,
    contactPolicy?: VoxelSweepContactPolicy,
  ): VoxelSweepHit | undefined {
    return sweepVoxelBox(this.world, start, end, halfExtents, contactPolicy);
  }

  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): VoxelHit | undefined {
    return traceSegment(this.world, start, end);
  }

  destroyTerrain(explosion: Explosion): DestructionCommit {
    const blast = applyBlast(this.world, explosion, 0);
    const collapse = this.#support.collapseAffected(blast.removedVoxels);
    const removedVoxels = [...blast.removedVoxels, ...collapse.removedVoxels];
    this.#recordRemovedVoxels(removedVoxels);
    this.#pendingStructureIds = [...collapse.pendingStructureIds];
    this.#lastBlastCenter = { ...explosion.center };
    return {
      center: { ...this.#lastBlastCenter },
      revision: collapse.revision,
      dirtyChunks: [...new Set([...blast.dirtyChunks, ...collapse.dirtyChunks])].sort(compareChunkKeys),
      removedVoxels,
      fragments: collapse.fragments,
      pendingStructureIds: collapse.pendingStructureIds,
    };
  }

  structureVoxelCount(id: string): number | undefined {
    return this.#structureVoxelCounts.get(id);
  }

  /** Removes one registered structure through the ordinary authoritative destruction pipeline. */
  destroyStructure(id: string): DestructionCommit {
    const cells = this.#structures.get(id);
    if (cells === undefined) throw new RangeError(`Unknown structure ${id}.`);

    const removedVoxels: RemovedVoxel[] = [];
    for (const coordinate of cells) {
      const materialId = this.world.getVoxel(coordinate.x, coordinate.y, coordinate.z);
      if (this.world.isSolidMaterial(materialId)) removedVoxels.push({ coordinate, materialId });
    }
    const edit = this.world.applyEdits(
      removedVoxels.map(({ coordinate }) => ({ coordinate, materialId: 0 })),
    );
    const collapse = removedVoxels.length === 0 ? undefined : this.#support.collapseAffected(removedVoxels);
    const allRemovedVoxels = [...removedVoxels, ...(collapse?.removedVoxels ?? [])];
    this.#recordRemovedVoxels(allRemovedVoxels);
    if (collapse !== undefined) this.#pendingStructureIds = [...collapse.pendingStructureIds];
    const center = structureCenter(cells, this.world.voxelSize);
    this.#lastBlastCenter = center;
    return {
      center,
      revision: collapse?.revision ?? edit.revision,
      dirtyChunks: [...new Set([...edit.dirtyChunks, ...(collapse?.dirtyChunks ?? [])])].sort(
        compareChunkKeys,
      ),
      removedVoxels: allRemovedVoxels,
      fragments: collapse?.fragments ?? [],
      pendingStructureIds: collapse?.pendingStructureIds ?? this.#pendingStructureIds,
    };
  }

  continueDestruction(): DestructionCommit | undefined {
    if (this.#pendingStructureIds.length === 0) return undefined;
    const collapse = this.#support.collapseAffected([]);
    this.#recordRemovedVoxels(collapse.removedVoxels);
    this.#pendingStructureIds = [...collapse.pendingStructureIds];
    return this.#collapseCommit(collapse);
  }

  #collapseCommit(collapse: CollapseResult): DestructionCommit {
    const first = collapse.fragments[0];
    const center = first
      ? {
          x: ((first.bounds.min.x + first.bounds.max.x + 1) / 2) * this.world.voxelSize,
          y: ((first.bounds.min.y + first.bounds.max.y + 1) / 2) * this.world.voxelSize,
          z: ((first.bounds.min.z + first.bounds.max.z + 1) / 2) * this.world.voxelSize,
        }
      : { ...this.#lastBlastCenter };
    return {
      center,
      revision: collapse.revision,
      dirtyChunks: collapse.dirtyChunks,
      removedVoxels: collapse.removedVoxels,
      fragments: collapse.fragments,
      pendingStructureIds: collapse.pendingStructureIds,
    };
  }

  #recordRemovedVoxels(removedVoxels: readonly RemovedVoxel[]): void {
    if (this.#structureIdByCell.size === 0) return;
    for (const { coordinate } of removedVoxels) {
      const id = this.#structureIdByCell.get(coordinateKey(coordinate));
      if (id === undefined) continue;
      const remaining = this.#structureVoxelCounts.get(id);
      if (remaining === undefined || remaining <= 0) continue;
      this.#structureVoxelCounts.set(id, remaining - 1);
    }
  }
}

const coordinateKey = ({ x, y, z }: Readonly<VoxelCoordinate>): string => `${x},${y},${z}`;

function structureCenter(cells: readonly Readonly<VoxelCoordinate>[], voxelSize: number): WorldVector3 {
  const first = cells[0];
  if (first === undefined) throw new RangeError('A registered structure cannot be empty.');
  let minX = first.x;
  let minY = first.y;
  let minZ = first.z;
  let maxX = first.x;
  let maxY = first.y;
  let maxZ = first.z;
  for (const coordinate of cells.slice(1)) {
    minX = Math.min(minX, coordinate.x);
    minY = Math.min(minY, coordinate.y);
    minZ = Math.min(minZ, coordinate.z);
    maxX = Math.max(maxX, coordinate.x);
    maxY = Math.max(maxY, coordinate.y);
    maxZ = Math.max(maxZ, coordinate.z);
  }
  return {
    x: ((minX + maxX + 1) / 2) * voxelSize,
    y: ((minY + maxY + 1) / 2) * voxelSize,
    z: ((minZ + maxZ + 1) / 2) * voxelSize,
  };
}
