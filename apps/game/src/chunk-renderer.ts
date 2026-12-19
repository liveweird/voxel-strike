import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { MergedSurfaceMesh } from '@voxel-strike/voxels';
import { geometryByteLength, projectWorldSpaceTextureCoordinates, shadeVoxelColors } from './chunk-geometry';
import type { ChunkMesh } from './voxel-world';

export type ColliderTopology = 'full' | 'merged';

export interface ChunkGeometrySource {
  getChunks(): readonly string[];
  meshChunk(key: string): ChunkMesh;
  meshCollisionChunk?(key: string): MergedSurfaceMesh;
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
  colliderVertices: number;
  colliderTriangles: number;
  collisionGeometryBytes: number;
}

interface ChunkView {
  mesh: Mesh;
  collider: PhysicsAggregate | undefined;
  collisionMesh: Mesh | undefined;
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
  shadeVoxelColors?: boolean;
  /** Enables world-space UVs, expressed as physical world units per texture repeat. */
  terrainTextureWorldScale?: number;
}

/** Synchronous presentation adapter. Geometry and optional colliders change together. */
export class ChunkRenderer {
  private readonly chunks = new Map<string, ChunkView>();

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
    const generatedAt = performance.now();
    const geometry = source.meshChunk(key);
    let meshGenerationMs = performance.now() - generatedAt;
    let collisionGeometryMs = 0;
    let meshUpdateMs = 0;
    let colliderRebuildMs = 0;
    const usesMergedCollider = this.options.physicsColliders && this.options.colliderTopology === 'merged';
    let collisionGeometry: MergedSurfaceMesh | undefined;

    if (usesMergedCollider) {
      if (!source.meshCollisionChunk) {
        throw new Error('Merged collider topology requires ChunkGeometrySource.meshCollisionChunk.');
      }
      const collisionGeometryStartedAt = performance.now();
      collisionGeometry = source.meshCollisionChunk(key);
      collisionGeometryMs = performance.now() - collisionGeometryStartedAt;
    }

    const old = this.chunks.get(key);

    if (old) {
      const colliderStartedAt = performance.now();
      old.collider?.dispose();
      old.collisionMesh?.dispose();
      if (old.collider || old.collisionMesh) colliderRebuildMs += performance.now() - colliderStartedAt;
      const updateStartedAt = performance.now();
      this.shadows.removeShadowCaster(old.mesh);
      old.mesh.dispose();
      this.chunks.delete(key);
      meshUpdateMs += performance.now() - updateStartedAt;
    }

    if (geometry.indices.length === 0) {
      return { meshGenerationMs, collisionGeometryMs, meshUpdateMs, colliderRebuildMs };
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
    const mesh = new Mesh(`voxel-chunk-${key}`, this.scene);
    // The core emits outward CCW triangles in right-handed world coordinates.
    mesh.sideOrientation = Material.CounterClockWiseSideOrientation;
    const vertexData = new VertexData();
    vertexData.positions = geometry.positions;
    vertexData.indices = geometry.indices;
    vertexData.colors = colors;
    vertexData.normals = normals;
    if (textureCoordinates) vertexData.uvs = textureCoordinates;
    vertexData.applyToMesh(mesh, false);
    mesh.material = this.material;
    mesh.receiveShadows = true;
    mesh.isPickable = true;
    this.shadows.addShadowCaster(mesh);
    meshUpdateMs += performance.now() - updateStartedAt;

    let collider: PhysicsAggregate | undefined;
    let collisionMesh: Mesh | undefined;
    let colliderVertices = 0;
    let colliderTriangles = 0;
    let collisionGeometryBytes = 0;
    if (this.options.physicsColliders) {
      const colliderStartedAt = performance.now();
      if (usesMergedCollider && collisionGeometry && collisionGeometry.indices.length > 0) {
        collisionMesh = new Mesh(`voxel-collider-${key}`, this.scene);
        collisionMesh.isVisible = false;
        collisionMesh.isPickable = false;
        collisionMesh.receiveShadows = false;
        const collisionVertexData = new VertexData();
        collisionVertexData.positions = collisionGeometry.positions;
        collisionVertexData.indices = collisionGeometry.indices;
        collisionVertexData.applyToMesh(collisionMesh, false);
        collider = new PhysicsAggregate(
          mesh,
          PhysicsShapeType.MESH,
          { mass: 0, mesh: collisionMesh },
          this.scene,
        );
        colliderVertices = collisionGeometry.positions.length / 3;
        colliderTriangles = collisionGeometry.indices.length / 3;
        collisionGeometryBytes =
          collisionGeometry.positions.byteLength + collisionGeometry.indices.byteLength;
      } else if (!usesMergedCollider) {
        collider = new PhysicsAggregate(mesh, PhysicsShapeType.MESH, { mass: 0 }, this.scene);
        colliderVertices = geometry.positions.length / 3;
        colliderTriangles = geometry.indices.length / 3;
      }
      colliderRebuildMs += performance.now() - colliderStartedAt;
    }

    this.chunks.set(key, {
      mesh,
      collider,
      collisionMesh,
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

  getGeometryStats(): ChunkGeometryStats {
    const stats: ChunkGeometryStats = {
      renderVertices: 0,
      renderTriangles: 0,
      colliderVertices: 0,
      colliderTriangles: 0,
      collisionGeometryBytes: 0,
    };
    for (const chunk of this.chunks.values()) {
      stats.renderVertices += chunk.renderVertices;
      stats.renderTriangles += chunk.renderTriangles;
      stats.colliderVertices += chunk.colliderVertices;
      stats.colliderTriangles += chunk.colliderTriangles;
      stats.collisionGeometryBytes += chunk.collisionGeometryBytes;
    }
    return stats;
  }

  dispose(): void {
    for (const { collider, collisionMesh, mesh } of this.chunks.values()) {
      collider?.dispose();
      collisionMesh?.dispose();
      this.shadows.removeShadowCaster(mesh);
      mesh.dispose();
    }
    this.chunks.clear();
  }
}
