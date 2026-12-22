import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate.js';
import { PhysicsShapeMesh } from '@babylonjs/core/Physics/v2/physicsShape.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { GreedyChunkMeshPair, MergedSurfaceMesh } from '@voxel-strike/voxels';
import { geometryByteLength, projectWorldSpaceTextureCoordinates, shadeVoxelColors } from './chunk-geometry';
import type { ChunkMesh } from './voxel-world';

export type ColliderTopology = 'full' | 'merged';

export interface ChunkGeometrySource {
  getChunks(): readonly string[];
  meshChunk(key: string): ChunkMesh;
  meshCollisionChunk?(key: string): MergedSurfaceMesh;
  /** Optional shared geometry pass for sources with matching dense render/collider meshes. */
  meshChunkPair?(key: string): GreedyChunkMeshPair | undefined;
}

export interface ChunkRenderTiming {
  meshGenerationMs: number;
  collisionGeometryMs: number;
  meshUpdateMs: number;
  colliderRebuildMs: number;
}

export interface ChunkGeometryStats {
  renderVertices: number;
  renderTriangles: number;
  /** Prepared collision surface, regardless of whether a Havok shape is active. */
  colliderVertices: number;
  colliderTriangles: number;
  activeColliderVertices: number;
  activeColliderTriangles: number;
  collisionGeometryBytes: number;
  activeCollisionGeometryBytes: number;
}

interface ChunkView {
  mesh: Mesh;
  collider: PhysicsAggregate | undefined;
  collisionMesh: Mesh | undefined;
  collisionGeometry: MergedSurfaceMesh | undefined;
  geometryBytes: number;
  renderVertices: number;
  renderTriangles: number;
  colliderVertices: number;
  colliderTriangles: number;
  collisionGeometryBytes: number;
}

export interface ChunkRendererOptions {
  physicsColliders?: boolean;
  colliderTopology?: ColliderTopology;
  /** Manual mode prepares collision geometry but installs Havok shapes only on request. */
  colliderActivation?: 'eager' | 'manual';
  shadeVoxelColors?: boolean;
  /** Enables world-space UVs, expressed as physical world units per texture repeat. */
  terrainTextureWorldScale?: number;
}

export interface ChunkColliderActivationResult {
  /** Whether an actual Havok shape was installed or disposed. */
  readonly changed: boolean;
  /** Synchronous Havok shape installation or disposal time. */
  readonly elapsedMs: number;
}

/** Synchronous presentation adapter with independently controllable optional colliders. */
export class ChunkRenderer {
  private readonly chunks = new Map<string, ChunkView>();
  private readonly requestedColliderKeys = new Set<string>();

  constructor(
    private readonly scene: Scene,
    private readonly material: StandardMaterial,
    private readonly shadows: ShadowGenerator,
    private readonly options: ChunkRendererOptions = {},
  ) {}

  rebuildAll(source: ChunkGeometrySource): void {
    this.dispose();
    for (const key of source.getChunks()) this.rebuildChunk(source, key);
  }

  rebuildChunk(source: ChunkGeometrySource, key: string): ChunkRenderTiming {
    const usesMergedCollider = this.options.physicsColliders && this.options.colliderTopology === 'merged';
    const generatedAt = performance.now();
    const pair = usesMergedCollider ? source.meshChunkPair?.(key) : undefined;
    const geometry = pair?.render ?? source.meshChunk(key);
    // The inseparable paired pass is recorded in meshGenerationMs. The
    // separate collisionGeometryMs phase is retained for legacy sources.
    let meshGenerationMs = performance.now() - generatedAt;
    let collisionGeometryMs = 0;
    let meshUpdateMs = 0;
    let colliderRebuildMs = 0;
    let collisionGeometry = pair?.collision;
    if (usesMergedCollider && !collisionGeometry) {
      if (!source.meshCollisionChunk) {
        throw new Error('Merged collider topology requires ChunkGeometrySource.meshCollisionChunk.');
      }
      const collisionGeometryStartedAt = performance.now();
      collisionGeometry = source.meshCollisionChunk(key);
      collisionGeometryMs = performance.now() - collisionGeometryStartedAt;
    }

    const old = this.chunks.get(key);

    if (geometry.indices.length === 0) {
      const requested = this.requestedColliderKeys.has(key);
      const removed = this.disposeChunk(key, false);
      if (requested) this.requestedColliderKeys.add(key);
      return { meshGenerationMs, collisionGeometryMs, ...removed };
    }

    const normalsStartedAt = performance.now();
    const normals = new Float32Array(geometry.positions.length);
    VertexData.ComputeNormals(geometry.positions, geometry.indices, normals, {
      useRightHandedSystem: this.scene.useRightHandedSystem,
    });
    const colors = this.options.shadeVoxelColors ? shadeVoxelColors(geometry, normals) : geometry.colors;
    const textureCoordinates =
      this.options.terrainTextureWorldScale !== undefined
        ? projectWorldSpaceTextureCoordinates(
            geometry.positions,
            normals,
            this.options.terrainTextureWorldScale,
          )
        : undefined;
    meshGenerationMs += performance.now() - normalsStartedAt;

    const updateStartedAt = performance.now();
    const mesh = old?.mesh ?? new Mesh(`voxel-chunk-${key}`, this.scene);
    const vertexData = new VertexData();
    vertexData.positions = geometry.positions;
    vertexData.indices = geometry.indices;
    vertexData.colors = colors;
    vertexData.normals = normals;
    if (textureCoordinates) vertexData.uvs = textureCoordinates;
    vertexData.applyToMesh(mesh, false);
    if (!old) {
      // The core emits outward CCW triangles in right-handed world coordinates.
      mesh.sideOrientation = Material.CounterClockWiseSideOrientation;
      mesh.material = this.material;
      mesh.receiveShadows = true;
      mesh.isPickable = true;
      this.shadows.addShadowCaster(mesh);
    }
    meshUpdateMs += performance.now() - updateStartedAt;

    let collider = old?.collider;
    let collisionMesh: Mesh | undefined;
    const colliderVertices = usesMergedCollider
      ? (collisionGeometry?.positions.length ?? 0) / 3
      : this.options.physicsColliders
        ? geometry.positions.length / 3
        : 0;
    const colliderTriangles = usesMergedCollider
      ? (collisionGeometry?.indices.length ?? 0) / 3
      : this.options.physicsColliders
        ? geometry.indices.length / 3
        : 0;
    const collisionGeometryBytes = usesMergedCollider
      ? (collisionGeometry?.positions.byteLength ?? 0) + (collisionGeometry?.indices.byteLength ?? 0)
      : 0;
    const colliderRequested =
      this.options.colliderActivation !== 'manual' || this.requestedColliderKeys.has(key);
    if (this.options.physicsColliders && colliderRequested) {
      const colliderStartedAt = performance.now();
      if (usesMergedCollider && collisionGeometry && collisionGeometry.indices.length > 0) {
        collisionMesh = createCollisionMesh(key, collisionGeometry, this.scene);
        collider = replaceOrCreateCollider(collider, mesh, collisionMesh, this.scene);
      } else if (!usesMergedCollider) {
        collider = replaceOrCreateCollider(collider, mesh, mesh, this.scene);
      } else {
        collider?.dispose();
        collider = undefined;
      }
      old?.collisionMesh?.dispose();
      colliderRebuildMs += performance.now() - colliderStartedAt;
    } else if (old?.collider || old?.collisionMesh) {
      const colliderStartedAt = performance.now();
      old.collider?.dispose();
      old.collisionMesh?.dispose();
      collider = undefined;
      colliderRebuildMs += performance.now() - colliderStartedAt;
    }

    this.chunks.set(key, {
      mesh,
      collider,
      collisionMesh,
      collisionGeometry,
      geometryBytes: geometryByteLength(geometry, normals, textureCoordinates),
      renderVertices: geometry.positions.length / 3,
      renderTriangles: geometry.indices.length / 3,
      colliderVertices,
      colliderTriangles,
      collisionGeometryBytes,
    });
    return { meshGenerationMs, collisionGeometryMs, meshUpdateMs, colliderRebuildMs };
  }

  get trackedGeometryBytes(): number {
    let bytes = 0;
    for (const chunk of this.chunks.values()) bytes += chunk.geometryBytes;
    return bytes;
  }

  get trackedCollisionGeometryBytes(): number {
    let bytes = 0;
    for (const chunk of this.chunks.values()) bytes += chunk.collisionGeometryBytes;
    return bytes;
  }

  /** Collision buffers retained by currently installed Havok shapes, without double-counting visible buffers. */
  get trackedActiveCollisionGeometryBytes(): number {
    let bytes = 0;
    for (const chunk of this.chunks.values()) {
      if (chunk.collider) bytes += chunk.collisionGeometryBytes;
    }
    return bytes;
  }

  get activeColliderCount(): number {
    let count = 0;
    for (const chunk of this.chunks.values()) count += Number(chunk.collider !== undefined);
    return count;
  }

  getGeometryStats(): ChunkGeometryStats {
    const stats: ChunkGeometryStats = {
      renderVertices: 0,
      renderTriangles: 0,
      colliderVertices: 0,
      colliderTriangles: 0,
      activeColliderVertices: 0,
      activeColliderTriangles: 0,
      collisionGeometryBytes: 0,
      activeCollisionGeometryBytes: 0,
    };
    for (const chunk of this.chunks.values()) {
      stats.renderVertices += chunk.renderVertices;
      stats.renderTriangles += chunk.renderTriangles;
      stats.colliderVertices += chunk.colliderVertices;
      stats.colliderTriangles += chunk.colliderTriangles;
      stats.collisionGeometryBytes += chunk.collisionGeometryBytes;
      if (chunk.collider) {
        stats.activeColliderVertices += chunk.colliderVertices;
        stats.activeColliderTriangles += chunk.colliderTriangles;
        stats.activeCollisionGeometryBytes += chunk.collisionGeometryBytes;
      }
    }
    return stats;
  }

  /**
   * Changes the requested collider state in manual mode. Empty or not-yet-admitted
   * chunks remember an active request until rebuilt or explicitly evicted. `changed`
   * reports an actual Havok shape transition, not merely a requested-state change.
   */
  setChunkColliderActive(key: string, active: boolean): ChunkColliderActivationResult {
    if (!this.options.physicsColliders || this.options.colliderActivation !== 'manual') {
      throw new Error('Manual collider activation requires physicsColliders and colliderActivation: manual.');
    }
    const requested = this.requestedColliderKeys.has(key);
    if (requested === active) return { changed: false, elapsedMs: 0 };
    if (active) this.requestedColliderKeys.add(key);
    else this.requestedColliderKeys.delete(key);

    const chunk = this.chunks.get(key);
    if (!chunk) return { changed: false, elapsedMs: 0 };
    const wasActive = chunk.collider !== undefined;
    const startedAt = performance.now();
    if (active) this.activateCollider(key, chunk);
    else this.deactivateCollider(chunk);
    const changed = wasActive !== (chunk.collider !== undefined);
    return { changed, elapsedMs: changed ? performance.now() - startedAt : 0 };
  }

  /** Releases a derived chunk without modifying the authoritative voxel source. */
  removeChunk(key: string): Pick<ChunkRenderTiming, 'meshUpdateMs' | 'colliderRebuildMs'> {
    return this.disposeChunk(key, true);
  }

  private disposeChunk(
    key: string,
    clearColliderRequest: boolean,
  ): Pick<ChunkRenderTiming, 'meshUpdateMs' | 'colliderRebuildMs'> {
    if (clearColliderRequest) this.requestedColliderKeys.delete(key);
    const chunk = this.chunks.get(key);
    if (!chunk) return { meshUpdateMs: 0, colliderRebuildMs: 0 };
    const colliderStartedAt = performance.now();
    chunk.collider?.dispose();
    chunk.collisionMesh?.dispose();
    const colliderRebuildMs =
      chunk.collider || chunk.collisionMesh ? performance.now() - colliderStartedAt : 0;
    const updateStartedAt = performance.now();
    this.shadows.removeShadowCaster(chunk.mesh);
    chunk.mesh.dispose();
    this.chunks.delete(key);
    return { meshUpdateMs: performance.now() - updateStartedAt, colliderRebuildMs };
  }

  private activateCollider(key: string, chunk: ChunkView): void {
    if (chunk.collider) return;
    if (this.options.colliderTopology === 'merged') {
      const geometry = chunk.collisionGeometry;
      if (!geometry || geometry.indices.length === 0) return;
      const collisionMesh = createCollisionMesh(key, geometry, this.scene);
      chunk.collider = replaceOrCreateCollider(undefined, chunk.mesh, collisionMesh, this.scene);
      chunk.collisionMesh = collisionMesh;
      return;
    }
    chunk.collider = replaceOrCreateCollider(undefined, chunk.mesh, chunk.mesh, this.scene);
  }

  private deactivateCollider(chunk: ChunkView): void {
    chunk.collider?.dispose();
    chunk.collisionMesh?.dispose();
    chunk.collider = undefined;
    chunk.collisionMesh = undefined;
  }

  get residentMeshCount(): number {
    return this.chunks.size;
  }

  dispose(): void {
    for (const key of this.chunks.keys()) this.removeChunk(key);
    this.requestedColliderKeys.clear();
  }
}

function createCollisionMesh(key: string, geometry: MergedSurfaceMesh, scene: Scene): Mesh {
  const collisionMesh = new Mesh(`voxel-collider-${key}`, scene);
  collisionMesh.isVisible = false;
  collisionMesh.isPickable = false;
  collisionMesh.receiveShadows = false;
  const collisionVertexData = new VertexData();
  collisionVertexData.positions = geometry.positions;
  collisionVertexData.indices = geometry.indices;
  collisionVertexData.applyToMesh(collisionMesh, false);
  return collisionMesh;
}

/** Keeps the static body registered while replacing only its authored mesh shape. */
function replaceOrCreateCollider(
  collider: PhysicsAggregate | undefined,
  transform: Mesh,
  shapeMesh: Mesh,
  scene: Scene,
): PhysicsAggregate {
  if (!collider) {
    return new PhysicsAggregate(transform, PhysicsShapeType.MESH, { mass: 0, mesh: shapeMesh }, scene);
  }

  const previousShape = collider.shape;
  const shape = new PhysicsShapeMesh(shapeMesh, scene);
  shape.material = collider.material;
  collider.body.shape = shape;
  collider.shape = shape;
  previousShape.dispose();
  return collider;
}
